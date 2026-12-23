"""Mutation tests for the independent quality gate, not checks for HTTP 200 alone."""
from copy import deepcopy
from test_training_intent import catalog, profile
from backend.core.training_intent import build_preview
from backend.core.training_quality import audit_plan
from backend.core.training_feedback import decide
from datetime import datetime, timedelta, timezone

def fixture(gear, priority="none", benchmarks=None, minutes=45, level="intermediate"):
    rows=catalog()
    plan=build_preview(profile(level=level,days=2,minutes=minutes),rows,goal="gain_muscle",priority=priority,
                       equipment=set(gear),benchmarks=benchmarks or {},barbell_step_kg=2.5 if "Штанга" in gear else None)
    return rows,plan

def audit(plan,rows,gear,anchors=(),benchmarks=None,minutes=45,level="intermediate"):
    return audit_plan(plan,{e.id:e for e in rows},have=set(gear)|{"Коврик","Собственный вес"},level=level,
                      minutes=minutes,count=2,required_anchors=anchors,benchmarks=benchmarks or {})

def codes(report):
    return {i["code"] for i in report["errors"]}

def test_rejects_duplicate_and_unavailable_exercise():
    rows,plan=fixture(["Гантели","Гантель"])
    broken=deepcopy(plan)
    broken["days"][0]["exercises"].append(deepcopy(broken["days"][0]["exercises"][0]))
    assert "duplicate_exercise" in codes(audit(broken,rows,["Гантели","Гантель"]))
    assert "equipment" in codes(audit(plan,rows,[]))

def test_rejects_missing_anchor_and_guessed_weight():
    gear=["Штанга","Стойки","Скамья"]; benchmark={"bench":{"weight_kg":75,"reps":8}}
    rows,plan=fixture(gear,"bench",benchmark)
    broken=deepcopy(plan)
    broken["days"][1]["exercises"]=[e for e in broken["days"][1]["exercises"] if not e["priority"]]
    assert "missing_priority" in codes(audit(broken,rows,gear,["Barbell_Bench_Press_-_Medium_Grip"],benchmark))
    broken=deepcopy(plan);item=broken["days"][0]["exercises"][0]
    item["planned_weights"]=[100]*item["sets"]
    assert "unconfirmed_load" in codes(audit(broken,rows,gear,["Barbell_Bench_Press_-_Medium_Grip"],benchmark))

def test_limited_home_plan_is_explicit_and_never_promises_a_balanced_pulling_plan():
    rows,plan=fixture([],level="beginner")
    q=plan["quality"]
    assert q["status"]=="limited"
    assert any(i["code"]=="missing_pull" for i in q["limitations"])
    assert "errors" not in q
    assert q["sets_per_rotation"].get("hip",0)>0

def test_missing_working_weight_is_calibration_not_a_fake_kg():
    rows,plan=fixture(["Гантели","Гантель"])
    first=plan["days"][0]["exercises"][0]
    assert first["calibration"]=="external_load"
    assert first.get("planned_weights") is None
    assert "калибров" in first["notes"].lower()
    assert plan["quality"]["calibration_exercises"]>0

def test_repeated_family_variation_and_invalid_duration_are_rejected():
    rows,plan=fixture(["Тренажёр","Блок"],minutes=60)
    b=deepcopy(plan); alt=next(e for e in rows if getattr(e,"source_id",None)=="Lying_Leg_Curls")
    alt2=next(e for e in rows if getattr(e,"source_id",None)=="Seated_Leg_Curl")
    for e in (alt,alt2):
        b["days"][0]["exercises"].append({"exercise_id":e.id,"source_id":e.source_id,"name":e.name,
            "sets":2,"reps":"8-12","rest_seconds":90,"unit":"reps","priority":False,"notes":"Тест"})
    assert "duplicate_role" in codes(audit(b,rows,["Тренажёр","Блок"],minutes=60))
    b=deepcopy(plan);b["days"][0]["estimated_minutes"]=1
    assert "duration_mismatch" in codes(audit(b,rows,["Тренажёр","Блок"],minutes=60))

def test_external_zero_record_never_becomes_a_progression_baseline():
    now=datetime(2026,12,22,tzinfo=timezone.utc)
    history=[{"at":now-timedelta(days=1),"sets":[{"number":i,"reps":12,"weight":0,"effort":"easy","duration":None} for i in (1,2)]}]
    result=decide("8-12",2,history,now,requires_external_load=True)
    assert result["code"]=="calibration"
    assert result["next_target"] is None

def test_two_hard_comparable_days_trigger_recovery_instead_of_progression():
    now=datetime(2026,12,22,tzinfo=timezone.utc)
    history=[{"at":now-timedelta(days=d),"sets":[{"number":i,"reps":6,"weight":50,"effort":"hard","duration":None} for i in (1,2)]} for d in (1,3)]
    result=decide("8-12",2,history,now,load_step_kg=2.5)
    assert result["code"]=="recovery"
    assert result["next_target"]["weight_kg"]<50

def test_weekly_and_rotating_progression_not_misclassified_as_stale():
    now=datetime(2026,12,22,tzinfo=timezone.utc)
    for gap,window in [(7,10),(8,11),(14,18)]:
        history=[{"at":now-timedelta(days=d),"sets":[{"number":i,"reps":12,"weight":50,"effort":"easy","duration":None} for i in (1,2)]} for d in (gap,2*gap)]
        result=decide("8-12",2,history,now,load_step_kg=2.5,max_gap_days=window)
        assert result["code"]=="ready", (gap,result)
        assert result["next_target"]["weight_kg"]==52.5
    assert decide("8-12",2,history,now+timedelta(days=5),load_step_kg=2.5,max_gap_days=18)["code"]=="return"

def test_three_comparable_stagnant_days_invite_review_not_unearned_increase():
    now=datetime(2026,12,22,tzinfo=timezone.utc)
    history=[{"at":now-timedelta(days=d),"sets":[{"number":i,"reps":9,"weight":50,"effort":"ok","duration":None} for i in (1,2)]} for d in (1,3,5)]
    result=decide("8-12",2,history,now,load_step_kg=2.5)
    assert result["code"]=="review_stall"
    assert result["next_target"]["weight_kg"]==50

def test_unknown_bodyweight_capacity_never_prescribes_multiple_strict_reps_blindly():
    import pytest
    from backend.core.training_intent import IntentError
    rows=catalog()
    push=build_preview(profile(days=2),rows,goal="maintain",priority="pushups",equipment=set())
    assert push["days"][0]["exercises"][0]["source_id"]=="NEXTLY_Wall_Pushup"
    assist=build_preview(profile(days=2),rows,goal="maintain",priority="pullups",equipment={"Турник","Резина"})
    assert assist["days"][0]["exercises"][0]["source_id"]=="Band_Assisted_Pull-Up"
    with pytest.raises(IntentError,match="подтягив"):
        build_preview(profile(days=2),rows,goal="maintain",priority="pullups",equipment={"Турник"})
    with pytest.raises(IntentError,match="стритлифт"):
        build_preview(profile(days=2),rows,goal="maintain",priority="streetlifting",equipment={"Турник","Брусья"})

def test_heavy_barbell_short_rest_fails_quality_gate():
    gear=["Штанга","Стойки","Скамья"]; benchmark={"bench":{"weight_kg":75,"reps":8}}
    rows,p=fixture(gear,"bench",benchmark)
    p["days"][0]["exercises"][0]["rest_seconds"]=45
    assert "priority_rest" in codes(audit(p,rows,gear,["Barbell_Bench_Press_-_Medium_Grip"],benchmark))

def test_generator_repairs_optional_role_collision_before_delivering_plan():
    p=profile(days=2,minutes=45);p.focus=["glutes"]
    plan=build_preview(p,catalog(),goal="gain_muscle",priority="none",equipment=set())
    for d in plan["days"]:
        hips={e["source_id"] for e in d["exercises"]} & {"Butt_Lift_Bridge","Single_Leg_Glute_Bridge","Glute_Kickback"}
        assert len(hips)==1
    assert plan["quality"]["repairs"]>=1
