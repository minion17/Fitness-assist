"""Version 1 phase policy. Rounds are rotations, not necessarily calendar weeks.

Prescriptions never promise load gains on dates. A lighter dose is explicit;
weight increases depend on logged comparable effort and available load steps.
"""
from copy import deepcopy
from types import SimpleNamespace as Obj

LABELS={
    'calibrate':('Вход и калибровка','Меньше стартовых рабочих подходов; уточняем фактическую нагрузку и технику.'),
    'build':('Рабочая фаза','Плановый объём, устойчивые движения. Прогресс по журналу, а не по номеру круга.'),
    'review':('Облегчённый круг и оценка','Сокращаем число рабочих подходов, сохраняем движения. Сверяем результаты и восстановление; максимумы не обязательны.'),
}

def phase_plan(rounds,goal,level,priority):
    if rounds not in (4,8,12): return []
    # This is a conservative product policy, not a universally optimal cycle.
    stable=level=='beginner' or (goal=='maintain' and priority=='none')
    phases=[]
    def add(a,b,kind):
        label,description=LABELS[kind]
        phases.append(dict(from_round=a,to_round=b,kind=kind,label=label,description=description,
                           set_delta=0 if kind=='build' else -1))
    add(1,1 if rounds==4 else 2,'calibrate')
    first=phases[-1]['to_round']+1
    if rounds==12 and not stable:
        add(first,5,'build');add(6,6,'review');add(7,11,'build')
    else:
        add(first,rounds-1,'build')
    add(rounds,rounds,'review')
    return phases


def phase_for(phases,number):
    return next((p for p in phases if p['from_round']<=number<=p['to_round']),None)


def apply_phase(items,phase):
    out=deepcopy(items)
    if not phase or phase.get('set_delta',0)>=0:
        return out
    for item in out:
        original=item['sets']
        item['sets']=max(1,original+phase['set_delta'])
        if item.get('planned_weights') is not None:
            item['planned_weights']=item['planned_weights'][:item['sets']]
    return out


def model_items(items):
    return [dict(planned_item_id=i.id,exercise_id=i.exercise_id,sets=i.sets,reps=i.reps,unit=i.unit,
                 rest_seconds=i.rest_seconds,planned_weights=i.planned_weights) for i in items]


def snapshot_items(snapshot):
    return [Obj(id=i['planned_item_id'],exercise_id=i['exercise_id'],sets=i['sets'],reps=i['reps'],unit=i['unit']) for i in snapshot]


def phases_of(program):
    return (getattr(program,'training_context',None) or {}).get('phase_plan') or []
