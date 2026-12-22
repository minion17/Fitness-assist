"""Cross-product of distinct training goals, capacities and equipment.

Synthetic consistency checks; they cannot establish physiological efficacy.
"""
from collections import Counter
from itertools import product
from test_training_intent import catalog,profile
from backend.core.training_intent import build_preview,IntentError
from backend.core.training_quality import adaptive_minutes
from backend.core.adaptive_roles import AXIAL_ACCESSORIES

GEARS=[
    set(),{"Гантели","Гантель"},{"Гиря","Гири"},{"Тренажёр"},{"Блок"},
    {"Штанга"},{"Штанга","Стойки","Скамья"},{"Турник"},{"Турник","Резина"},
    {"Гантели","Гантель","Скамья","Блок","Тренажёр"}
]
def check(p,rows,gear,minutes,n):
    by={e.id:e for e in rows}
    assert len(p["days"])==n
    for d in p["days"]:
        assert len(d["exercises"])>=2
        assert len({e["exercise_id"] for e in d["exercises"]})==len(d["exercises"])
        assert adaptive_minutes(d["exercises"])==d["estimated_minutes"]<=minutes
        assert all(set(by[e["exercise_id"]].equipment)<=gear|{"Собственный вес","Коврик"} for e in d["exercises"])
        if any(e["source_id"]=="Barbell_Deadlift" and e["priority"] for e in d["exercises"]):
            assert not {e["source_id"] for e in d["exercises"]}&AXIAL_ACCESSORIES

def test_general_240_profiles():
    rows=catalog(); success=Counter()
    for goal,level,gear,n in product(("lose_fat","gain_muscle","maintain","recompose"),("beginner","advanced"),GEARS,(2,3,4)):
        p=build_preview(profile(level,n,60),rows,goal=goal,priority="none",equipment=gear)
        check(p,rows,gear,60,n)
        assert p["quality"]["status"] in {"ready_to_review","calibration","limited"}
        assert all(e["source_id"] not in {"Pushups","Pullups"} for day in p["days"] for e in day["exercises"])
        success[goal]+=1
    assert sum(success.values())==240

def test_strength_goals_48_profiles_and_explicit_negative_cases():
    rows=catalog(); success=0
    for goal,level,n,priority in product(("maintain","gain_muscle"),("beginner","advanced"),(2,3,4),("bench","squat","deadlift","powerlifting")):
        gear={"Штанга","Стойки","Скамья"}; bench={"bench":{"weight_kg":60,"reps":8},"squat":{"weight_kg":90,"reps":6},"deadlift":{"weight_kg":100,"reps":6}}
        p=build_preview(profile(level,n,90),rows,goal=goal,priority=priority,equipment=gear,barbell_step_kg=2.5,
                        benchmarks=bench if priority=="powerlifting" else {priority:bench[priority]})
        check(p,rows,gear,90,n)
        for day in p["days"]:
            for e in day["exercises"]:
                if e.get("priority") and e.get("planned_weights"):
                    assert all(w<=bench[{"Barbell_Bench_Press_-_Medium_Grip":"bench","Barbell_Squat":"squat","Barbell_Deadlift":"deadlift"}[e["source_id"]]]["weight_kg"] for w in e["planned_weights"])
        success+=1
    assert success==48
    for priority in ("bench","squat","deadlift","powerlifting","first_pullup","streetlifting"):
        try:build_preview(profile("advanced",3,60),rows,goal="maintain",priority=priority,equipment=set())
        except IntentError as exc:assert str(exc)
        else:raise AssertionError(f"unsupported priority accepted: {priority}")
