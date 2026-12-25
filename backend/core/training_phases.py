"""Version 1 phase policy. Rounds are rotations, not necessarily calendar weeks.

Prescriptions never promise load gains on dates. A lighter dose is explicit;
weight increases depend on logged comparable effort and available load steps.
"""
from copy import deepcopy
from types import SimpleNamespace as Obj

LABELS={
    'calibrate':('Вход и калибровка','Меньше стартовых рабочих подходов; уточняем фактическую нагрузку и технику.'),
    'build':('Рабочая фаза','Плановый объём, устойчивые движения. Прогресс по журналу, а не по номеру круга.'),
    'strength_practice':('Силовая практика','В основных подходах приоритетного подъёма 3–5 вместо 4–6 повторов. Не увеличиваем стартовый вес по календарю; рабочий вес уточняется по факту.'),
    'review':('Облегчённый круг и оценка','Сокращаем число рабочих подходов, сохраняем движения. Сверяем результаты и восстановление; максимумы не обязательны.'),
}

def phase_plan(rounds,goal,level,priority):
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
    add(1,1 if rounds==4 else 2,'calibrate')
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
