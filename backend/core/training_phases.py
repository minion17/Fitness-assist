"""Version 1 phase policy. Rounds are rotations, not necessarily calendar weeks.

Prescriptions never promise load gains on dates. A lighter dose is explicit;
weight increases depend on logged comparable effort and available load steps.
"""
from copy import deepcopy
from math import isfinite
import re
from types import SimpleNamespace as Obj

LABELS={
    'calibrate':('Вход и калибровка','Меньше стартовых рабочих подходов; уточняем фактическую нагрузку и технику.'),
    'build':('Рабочая фаза','Плановый объём, устойчивые движения. Прогресс по журналу, а не по номеру круга.'),
    'strength_practice':('Силовая практика','В основных подходах приоритетного подъёма 3–5 вместо 4–6 повторов. Не увеличиваем стартовый вес по календарю; рабочий вес уточняется по факту.'),
    'review':('Облегчённый круг и оценка','Сокращаем число рабочих подходов, сохраняем движения. Сверяем результаты и восстановление; максимумы не обязательны.'),
}

def phase_plan(rounds,goal,level,priority,*,confirmed_baseline=False):
    if rounds not in (4,8,12): return []
    # This is a conservative product policy, not a universally optimal cycle.
    stable=level=='beginner' or (goal=='maintain' and priority=='none')
    practice_sources={
        'bench':['Barbell_Bench_Press_-_Medium_Grip'],
        'squat':['Barbell_Squat'],
        'deadlift':['Barbell_Deadlift'],
        'powerlifting':['Barbell_Squat','Barbell_Bench_Press_-_Medium_Grip','Barbell_Deadlift'],
    }.get(priority,[]) if level=='advanced' else []
    phases=[]
    def add(a,b,kind):
        label,description=LABELS[kind]
        phases.append(dict(from_round=a,to_round=b,kind=kind,label=label,description=description,
                           set_delta=0 if kind in {'build','strength_practice'} else -1))
        if kind=='strength_practice':
            phases[-1]['rep_override']={'sources':practice_sources,'from':'4-6','to':'3-5'}
    # An experienced eight-round athlete needs three same-dose working
    # exposures (two observations plus a third opportunity to use feedback)
    # before the mid-block review. Two calibration rounds left no such window.
    short_calibration = rounds==4 or (rounds==8 and level=='advanced' and not stable and confirmed_baseline)
    add(1,1 if short_calibration else 2,'calibrate')
    first=phases[-1]['to_round']+1
    if rounds==8 and level=='advanced' and not stable:
        add(first,4,'build');add(5,5,'review');add(6,7,'strength_practice' if practice_sources else 'build')
    elif rounds==12 and not stable:
        add(first,5,'build');add(6,6,'review')
        if practice_sources:
            add(7,8,'build');add(9,11,'strength_practice')
        else:
            add(7,11,'build')
    else:
        add(first,rounds-1,'build')
    add(rounds,rounds,'review')
    return phases


def phase_for(phases,number):
    return next((p for p in phases if p['from_round']<=number<=p['to_round']),None)


def apply_phase(items,phase):
    out=deepcopy(items)
    if not phase:
        return out
    delta=min(0,phase.get('set_delta',0))
    rule=phase.get('rep_override') or {}
    for item in out:
        original=item['sets']
        item['sets']=max(1,original+delta)
        if delta<0 and item.get('planned_weights') is not None:
            item['planned_weights']=item['planned_weights'][:item['sets']]
        if (item.get('unit','reps')=='reps' and item.get('source_id') in rule.get('sources',[])
                and item.get('reps')==rule.get('from')):
            item['reps']=rule['to']
    return out


def comparable_prescription(a,b):
    return a['sets']==b['sets'] and a['reps']==b['reps']


def _rep_minimum(reps):
    m=re.fullmatch(r"\s*(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?\s*", str(reps))
    return int(m[1]) if m and 1<=int(m[1])<=int(m[2] or m[1]) else None


def phase_observation_status(event):
    """Judge a changed-dose observation against its own stored prescription."""
    count=event.get('prescribed_count'); minimum=_rep_minimum(event.get('prescribed_reps'))
    rows=event['sets']
    if (not isinstance(count,int) or not 1<=count<=50 or minimum is None or len(rows)!=count
            or sorted(x['number'] for x in rows)!=list(range(1,count+1))
            or any(x['duration'] is not None or not isinstance(x['reps'],int) or x['reps']<=0 for x in rows)):
        return 'insufficient'
    if any(x.get('effort')=='hard' for x in rows):
        return 'hard'
    if any(x['reps']<minimum for x in rows):
        return 'below_range'
    return 'ok'


def contiguous_prescription_history(events,count,reps):
    """Latest contiguous comparable dose; a changed prescription breaks the streak.

    Never resurrect pre-review evidence merely because working volume repeats.
    Input is newest-first, as read from the ordered session journal.
    """
    comparable=[]
    for event in events:
        if event.get('prescribed_count')!=count or event.get('prescribed_reps')!=reps:
            break
        comparable.append(event)
    return comparable


def constrain_phase_starter(previous,observed):
    """A new block cannot discard a lower recent working weight.

    Unknown slots remain manual. A lighter phase alone cannot justify a
    heavier starter than the previous safe recommendation.
    """
    if observed is None:
        return None
    if previous is None:
        return list(observed)
    return [min(old,new) if old is not None and new is not None else None
            for old,new in zip(previous,observed)] if len(previous)==len(observed) else None


def phase_starter_weights(event,next_count,next_reps,now,max_gap_days,is_bodyweight,*,allow_partial=False):
    """Carry observed load, never progression, across a change in prescription.

    Uniform working load can be carried as before. Mixed load is preserved only
    for observed corresponding slots; a new program draft can explicitly carry
    None for additional unknown slots, whereas session feedback needs all slots.
    """
    age=(now.date()-event['at'].astimezone(now.tzinfo).date()).days
    minimum=_rep_minimum(next_reps)
    if (not 0<=age<max_gap_days or not 1<=next_count<=50 or minimum is None
            or phase_observation_status(event)!='ok'):
        return None
    rows=sorted(event['sets'],key=lambda x:x['number'])
    # Expanding the dose after a phase is a new workload even if kg stays
    # constant. An unrated final set cannot confirm readiness for more sets.
    if next_count>len(rows) and rows[-1].get('effort') not in ('easy','ok'):
        return None
    weights=[x['weight'] for x in rows]
    if (any(x.get('assistance') or x['reps']<minimum for x in rows)
            or any(not isinstance(w,(int,float)) or isinstance(w,bool) or not isfinite(w) or not 0<=w<=500
                   or (w!=0 if is_bodyweight else w==0) for w in weights)):
        return None
    if len(set(weights))==1:
        return weights[:1]*next_count
    if next_count<=len(weights):
        return weights[:next_count]
    return weights+[None]*(next_count-len(weights)) if allow_partial else None


def model_items(items):
    return [dict(planned_item_id=i.id,exercise_id=i.exercise_id,source_id=i.exercise.source_id,sets=i.sets,reps=i.reps,unit=i.unit,
                 rest_seconds=i.rest_seconds,planned_weights=i.planned_weights,superset=getattr(i,"superset",None),notes=getattr(i,"notes",None)) for i in items]


def project_day(day,phase):
    """Read-only view for the bot; use the same phase transform as the player."""
    payload=apply_phase(model_items(day.items),phase)
    return Obj(id=day.id,day_name=day.day_name,phase_label=phase['label'],
               items=[Obj(exercise=i.exercise,**p) for i,p in zip(day.items,payload)])


def snapshot_items(snapshot):
    return [Obj(id=i['planned_item_id'],exercise_id=i['exercise_id'],sets=i['sets'],reps=i['reps'],unit=i['unit']) for i in snapshot]


def phases_of(program):
    return (getattr(program,'training_context',None) or {}).get('phase_plan') or []
