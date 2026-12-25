"""Specialties must be different training prescriptions, not renamed generic days."""
from copy import deepcopy
from test_training_intent import catalog, profile
from backend.core.training_intent import build_preview
from backend.core.training_quality import audit_plan

FULL={"Штанга","Стойки","Скамья","Гантели","Гантель","Блок","Тренажёр"}
MIN={"Штанга","Стойки","Скамья"}
BENCH="Barbell_Bench_Press_-_Medium_Grip"
SQUAT="Barbell_Squat"
DEAD="Barbell_Deadlift"
UNSUPPORTED={"Bent_Over_Barbell_Row","Bent_Over_Two-Dumbbell_Row","Stiff-Legged_Barbell_Deadlift","Stiff-Legged_Dumbbell_Deadlift"}
TRICEPS={"Triceps_Pushdown","Cable_One_Arm_Tricep_Extension","Lying_Triceps_Press","Lying_Dumbbell_Tricep_Extension"}
def plan(priority, days=4, gear=FULL, level="advanced", mins=60, reps=6):
    return build_preview(profile(level,days,mins),catalog(),goal="gain_muscle",priority=priority,equipment=gear,barbell_step_kg=2.5,
                       benchmarks={priority:{"weight_kg":100,"reps":reps}} if priority!="powerlifting" else {"bench":{"weight_kg":100,"reps":6},"squat":{"weight_kg":120,"reps":5},"deadlift":{"weight_kg":150,"reps":5}})
def sources(d):return {e["source_id"] for e in d["exercises"]}

def test_bench_has_real_upper_lower_support_and_triceps():
    p=plan("bench")
    a,b,c,d=p["days"]
    assert a["exercises"][0]["source_id"]==c["exercises"][0]["source_id"]==BENCH
    assert a["exercises"][0]["emphasis"]=="work"
    assert c["exercises"][0]["emphasis"]=="volume"
    assert a["exercises"][0]["planned_weights"][0]>c["exercises"][0]["planned_weights"][0]
    assert sources(a)&TRICEPS and sources(c)&TRICEPS
    assert not sources(a)&{"Leg_Press", "Stiff-Legged_Dumbbell_Deadlift"}
    assert not (sources(b)|sources(d)) & {BENCH,"Leverage_Chest_Press","Cable_Chest_Press","Standing_Dumbbell_Press"}
    assert sources(b)&{"Leg_Press",SQUAT}
    assert sources(b)&{"Stiff-Legged_Dumbbell_Deadlift","Butt_Lift_Bridge"}

def test_squat_preserves_priority_and_lower_fatigue_support():
    p=plan("squat")
    a,b,c,d=p["days"]
    assert a["exercises"][0]["source_id"]==c["exercises"][0]["source_id"]==SQUAT
    assert SQUAT not in sources(b)|sources(d)
    assert not sources(a)&{"Stiff-Legged_Dumbbell_Deadlift","Stiff-Legged_Barbell_Deadlift"}
    assert sources(a)&{"Lying_Leg_Curls","Seated_Leg_Curl","Butt_Lift_Bridge"}
    assert sources(b)&{"Leverage_Chest_Press",BENCH}

def test_deadlift_work_and_technique_do_not_stack_unsupported_hinges():
    for gear in (MIN,FULL):
        for n in (2,3,4):
            p=plan("deadlift",days=n,gear=gear)
            anchors=[d for d in p["days"] if d["exercises"][0]["source_id"]==DEAD]
            assert len(anchors)==2
            work,technique=anchors
            assert work["exercises"][0]["emphasis"]=="work" and technique["exercises"][0]["emphasis"]=="light"
            assert technique["exercises"][0]["planned_weights"][0]<work["exercises"][0]["planned_weights"][0]
            assert technique["exercises"][0]["reps"]=="4-6"
            for day in anchors:
                assert not sources(day)&UNSUPPORTED
            assert all(not sources(d)&{"Stiff-Legged_Barbell_Deadlift","Stiff-Legged_Dumbbell_Deadlift"} for d in p["days"] if d not in anchors)

def test_powerlifting_no_unsupported_row_after_heavy_deadlift():
    for n in (2,3,4):
        p=plan("powerlifting",days=n,gear=MIN)
        for day in p["days"]:
            if any(e["source_id"]==DEAD and e["priority"] for e in day["exercises"]):
                assert not sources(day)&UNSUPPORTED

def test_even_experienced_unknown_pushup_capacity_uses_calibration():
    p=build_preview(profile("advanced",2,45),catalog(),goal="gain_muscle",priority="none",equipment={"Турник"})
    assert all("Pushups" not in sources(d) and "Pullups" not in sources(d) for d in p["days"])
    assert any("NEXTLY_Wall_Pushup" in sources(d) for d in p["days"])

def test_gate_rejects_fatigue_conflict_not_just_generator_order():
    rows=catalog()
    p=plan("deadlift",days=2,gear=MIN)
    x=next(e for e in rows if getattr(e,"source_id",None)=="Bent_Over_Barbell_Row")
    broken=deepcopy(p)
    broken["days"][0]["exercises"].append(dict(exercise_id=x.id,source_id=x.source_id,sets=2,reps="8-12",rest_seconds=90,unit="reps",priority=False))
    result=audit_plan(broken,{e.id:e for e in rows},have=MIN|{"Собственный вес","Коврик"},level="advanced",minutes=60,count=2,required_anchors=[DEAD],benchmarks={"deadlift":{"reps":6,"weight_kg":100}})
    assert any(e["code"]=="fatigue_conflict" for e in result["errors"])


def test_calendar_report_is_a_real_window_not_weekly_guess():
    from backend.core.training_quality import calendar_quality
    from datetime import date
    p=plan("bench",days=3)
    schedule={"kind":"7_7","anchor":"2026-12-21","sessions":3}
    calendar_quality(p,schedule,date(2026,12,21))
    windows=p["quality"]["calendar_volume"]
    assert [w["sessions"] for w in windows[:2]]==[3,0]
    assert sum(w["sessions"] for w in windows)==len(p["days"])*p["cycle_weeks"]
    # The calendar reports the actual first calibration phase, not the base working template.
    assert windows[0]["sets_by_role"]["press"]==3
    assert windows[1]["sets_by_role"]=={}
    assert not any(w.get("muscle_volume") for w in windows)

def test_flexible_schedule_repeats_requested_dose_not_every_two_days():
    from backend.core.training_schedule import upcoming_dates
    from datetime import date
    for n in (2,3,4):
        config={"kind":"flexible","sessions":n,"anchor":"2026-12-21"}
        dates=upcoming_dates(config,date(2026,12,21),2*n)
        assert sum(d<date(2026,12,28) for d in dates)==n
        assert dates[n]==date(2026,12,28)
