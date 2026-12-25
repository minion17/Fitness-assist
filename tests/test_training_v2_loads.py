from test_training_intent import catalog,profile
from backend.core.training_intent import build_preview
from backend.api.main import TrainingIntakeIn, e1rm


def test_weighted_pullup_goal_and_confirmed_load_step():
    b={'pullups':{'reps':10,'mode':'weighted','weight_kg':20}}
    TrainingIntakeIn(priority='pullups',benchmarks=b,target_reps=6,target_weight_kg=35)
    r=build_preview(profile('advanced',3,60),catalog(),goal='gain_muscle',priority='pullups',equipment={'Турник'},benchmarks=b,target_reps=6,target_weight_kg=35,equipment_steps={'added_weight':1.25})
    assert r['strength_target']['weight_kg']==35
    anchors=[i for d in r['days'] for i in d['exercises'] if i['source_id']=='Pullups' and i['priority']]
    assert anchors and all(i['load_step_kg']==1.25 for i in anchors)
    assert all(w<=20 for i in anchors for w in (i['planned_weights'] or []))


def test_general_can_use_reported_strength_without_guessing_load():
    b={'bench':{'reps':8,'weight_kg':80},'squat':{'reps':8,'weight_kg':100}}
    TrainingIntakeIn(priority='none',benchmarks=b)
    r=build_preview(profile('advanced',3,90),catalog(),goal='gain_muscle',priority='none',equipment={'Штанга','Стойки','Скамья','Гантели','Гантель'},benchmarks=b,barbell_step_kg=2.5,equipment_steps={'dumbbell':1})
    movements=[e for d in r['days'] for e in d['exercises']]
    weighted=[e for e in movements if e['source_id'] in {'Barbell_Squat','Barbell_Bench_Press_-_Medium_Grip'}]
    assert weighted and all(e['planned_weights'] and e['load_step_kg']==2.5 for e in weighted)
    assert any(e.get('load_step_kg')==1 for e in movements)
    assert e1rm(100,1)==100
