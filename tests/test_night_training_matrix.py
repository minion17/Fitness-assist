"""Accelerated synthetic scenarios: verify contracts, not actual training outcomes."""
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache

import pytest

from test_training_intent import catalog, profile
from test_training_persona_matrix import CASES as ORIGINAL
from backend.core.adaptive_roles import AXIAL_ACCESSORIES
from backend.core.training_intent import build_preview, IntentError, BENCHMARK_KEYS, MACHINE_SOURCES
from backend.core.training_quality import adaptive_minutes, calendar_quality
from backend.core.training_schedule import upcoming_dates, schedule_slots, cycle_progress
from backend.core.training_block_schedule import next_block_schedule
from backend.core.training_feedback import decide, comparison_gap
from backend.core.training_block_review import review_item

TODAY = date(2026, 12, 24)
NOW = datetime(2026, 12, 24, 18, tzinfo=timezone.utc)
BB = ["Штанга", "Стойки", "Скамья"]
DB = ["Гантели", "Гантель"]
KB = ["Гиря", "Гири"]

def case(label, sex, level, gear, priority="none", benchmarks=None, minutes=60,
         goal="gain_muscle", schedule=None, machines=None, cycle=4, year=1990):
    return dict(label=label, sex=sex, birth_year=year, experience=level,
        equipment=gear, priority=priority, benchmarks=benchmarks or {}, minutes=minutes,
        goal=goal, schedule=schedule or {"kind":"weekly","weekdays":[0,2,4]},
        machine_access=machines, cycle_weeks=cycle, weight_kg=72, height_cm=172)

CASES = ORIGINAL + [
    case("short-gym", "male", "advanced", BB, minutes=20),
    case("short-home", "female", "intermediate", KB, minutes=20),
    case("older-home", "female", "beginner", [], minutes=30, goal="maintain",year=1958),
    case("dumbbell-home", "male", "advanced", DB, minutes=30,cycle=8),
    case("shift-off", "female", "intermediate", DB, schedule={"kind":"7_7","anchor":"2026-12-17","sessions":3}),
    case("leg-press-pull", "female", "intermediate", DB, machines={"level":"many","types":["leg_press","lat_pulldown"]}),
    case("machine-unknown", "male", "beginner", ["Блок","Тренажёр"]+KB, machines={"level":"many","types":[]}),
    case("standing-leg-curl", "female", "advanced", DB, machines={"level":"few","types":["leg_curl_standing"]},schedule={"kind":"weekly","weekdays":[0,1,3,5]}),
    case("squat", "male", "intermediate", BB, "squat", {"squat":{"weight_kg":90,"reps":6}},cycle=12),
    case("deadlift", "female", "advanced", BB+DB, "deadlift", {"deadlift":{"weight_kg":85,"reps":5}},minutes=90),
    case("barbell-no-rack", "male", "intermediate", ["Штанга"],minutes=45),
    case("three-weighted-pullups", "male", "advanced", ["Турник"], "pullups", {"pullups":{"weight_kg":15,"reps":3,"mode":"weighted"}}),
    case("four-weighted-dips", "female", "advanced", ["Брусья"], "dips", {"dips":{"weight_kg":7.5,"reps":4,"mode":"weighted"}}),
    case("weighted-streetlifting-short", "male", "advanced", ["Турник","Брусья"], "streetlifting",
         {"pullups":{"weight_kg":15,"reps":3,"mode":"weighted"},"dips":{"weight_kg":20,"reps":4,"mode":"weighted"}}),
    case("wall", "female", "beginner", [], "pushups", {"pushups":{"reps":12,"mode":"wall"}},minutes=20),
    case("incline", "male", "beginner", ["Платформа"], "pushups", {"pushups":{"reps":9,"mode":"incline"}},minutes=30),
    case("capacity-new", "female", "intermediate", ["Турник"]+DB, benchmarks={"pullups":{"reps":7,"mode":"bodyweight"},"pushups":{"reps":11,"mode":"bodyweight"}}),
    case("2-2-shift", "male", "intermediate", BB+DB, schedule={"kind":"2_2","anchor":"2026-12-22"},goal="maintain"),
]
@lru_cache
def rows():
    return catalog()

def preview(c):
    schedule=c["schedule"]
    count=schedule_slots(schedule)
    p=profile(c["experience"],count,90)  # deliberate old value: new request wins
    p.sex,p.birth_year,p.weight_kg,p.height_cm=(c[k] for k in ("sex","birth_year","weight_kg","height_cm"))
    return build_preview(p,rows(),goal=c["goal"],priority=c["priority"],
        equipment=set(c["equipment"]),benchmarks=c["benchmarks"],session_count=count,
        session_minutes=c["minutes"],barbell_step_kg=2.5 if "Штанга" in c["equipment"] else None,
        cycle_weeks=c.get("cycle_weeks",4),machine_access=c.get("machine_access"))

@pytest.mark.parametrize("c",CASES,ids=[c["label"] for c in CASES])
def test_persona_plan_and_cycle(c):
    p=preview(c)
    config=c["schedule"]
    count=schedule_slots(config)
    assert len(p["days"])==count
    by_id={e.id:e for e in rows()}
    gear=set(c["equipment"])|{"Коврик","Собственный вес"}
    machines=c.get("machine_access")
    if machines is not None:
        gear-= {"Блок","Тренажёр"}
        if machines["types"]:
            gear|={"Блок","Тренажёр"}
        allowed=set().union(*(MACHINE_SOURCES[t] for t in machines["types"]))
    for d in p["days"]:
        ex=d["exercises"]
        assert ex and len({e["exercise_id"] for e in ex})==len(ex)
        assert adaptive_minutes(ex)==d["estimated_minutes"]<=c["minutes"]
        assert sum(e["sets"] for e in ex)<=(10 if c["experience"]=="beginner" else 16)
        for e in ex:
            assert e["notes"]
            assert set(by_id[e["exercise_id"]].equipment)<=gear
            if machines is not None and set(by_id[e["exercise_id"]].equipment)&{"Блок","Тренажёр"}:
                assert e["source_id"] in allowed
            if e["source_id"] in {"Standing_Leg_Curl","Dumbbell_Seated_One-Leg_Calf_Raise"}:
                assert "На каждую сторону" in e["notes"]
            if e.get("planned_weights"):
                expected=c["benchmarks"][BENCHMARK_KEYS[e["source_id"]]]["weight_kg"]
                assert all(0<=w<=expected for w in e["planned_weights"])
        if any(e["source_id"]=="Barbell_Deadlift" and e["priority"] for e in ex):
            assert not ({e["source_id"] for e in ex}&AXIAL_ACCESSORIES)
    if c["label"]=="short-gym":
        assert "missing_hip" not in {v["code"] for v in p["quality"]["limitations"]}
        assert "missing_pull" not in {v["code"] for v in p["quality"]["limitations"]}
    calendar_quality(p,config,TODAY)
    calendar=p["quality"]["calendar_volume"]
    assert calendar[0]["from"]==TODAY.isoformat()
    assert calendar[1]["from"]==(TODAY+timedelta(days=7)).isoformat()
    if c["label"]=="shift-off":
        assert calendar[0]["sessions"]==0 and calendar[1]["sessions"]==3
    rounds=c.get("cycle_weeks",4)
    dates=upcoming_dates(config,TODAY,count*rounds+1)
    ids=list(range(1,count+1))
    logs=[]
    for i,dt in enumerate(dates[1:]): # first planned slot missed
        at=datetime.combine(dt,datetime.min.time(),timezone.utc)
        logs.append((ids[i%count],at))
        if i==0: logs.append((ids[(i+1)%count],at+timedelta(hours=1)))
    progress,last=cycle_progress(ids,rounds,logs,timezone.utc)
    assert progress["completed_rounds"]==rounds and progress["next_day_id"] is None
    assert last==dates[-1]
    next_config=next_block_schedule(config,None,count,last,last)
    assert upcoming_dates(next_config,last,1)[0]>last

@pytest.mark.parametrize("c",CASES,ids=[c["label"] for c in CASES])
def test_persona_completed_workload_history(c):
    p=preview(c)
    e=next((e for d in p["days"] for e in d["exercises"] if e.get("unit","reps")=="reps"))
    count=e["sets"]
    high=int(e["reps"].replace("–","-").split("-")[-1])
    gap=comparison_gap(c["schedule"])
    external=e.get("calibration")=="external_load" or bool(e.get("planned_weights"))
    weight=50 if external else 0
    assistance=e.get("calibration") in {"assistance","bodyweight_skill"}
    options={"load_step_kg":2.5,"max_gap_days":gap,"requires_external_load":external,
        "bodyweight_progression":not external,"band_assisted":e.get("calibration")=="assistance",
        "skill_stage":"wall" if e["source_id"]=="NEXTLY_Wall_Pushup" else "incline" if e["source_id"]=="Incline_Push-Up" else None}
    def event(days, effort="easy", n=count, setup="same"):
        return dict(at=NOW-timedelta(days=days),sets=[dict(number=i+1,reps=high,duration=None,weight=weight,effort=effort,assistance=setup if assistance else None) for i in range(n)])
    def feedback(data,**kw):
        return decide(e["reps"],count,data,NOW,**(options|kw))
    assert feedback([])["code"] in {"calibration","baseline"}
    assert feedback([event(1),event(1)])["code"]=="hold"
    assert feedback([event(1),event(3)])["code"] in {"ready","bodyweight","less_assistance","skill_progression"}
    assert feedback([event(1,n=count-1)])["code"]=="insufficient"
    assert feedback([event(gap)])["code"]=="return"
    assert feedback([event(1,"hard"),event(3,"hard")])["code"]=="recovery"
    assert feedback([event(1),event(3)],allow_increase=False)["code"]=="maintain"
    if assistance:
        assert feedback([event(1),event(3,setup="different")])["code"]=="hold"

@pytest.mark.parametrize("priority",["bench","squat","deadlift","powerlifting","first_pullup"])
def test_missing_equipment_rejects_goal(priority):
    with pytest.raises(IntentError):
        build_preview(profile(),rows(),goal="maintain",priority=priority,equipment=set())
