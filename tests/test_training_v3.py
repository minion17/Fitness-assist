from datetime import date, datetime, timedelta, timezone
from backend.core.training_intent import build_preview
from backend.core.training_quality import calendar_quality
from backend.core.training_phases import phase_plan, phase_for
from test_training_intent import catalog, profile

TODAY=date(2026,12,21)
NOW=datetime(2026,12,21,12,tzinfo=timezone.utc)
GEAR={"Штанга","Стойки","Скамья","Гантели","Гантель"}

def plan(rounds=8, level="advanced"):
    return build_preview(profile(level,3,60),catalog(),goal="gain_muscle",priority="bench",equipment=GEAR,
                         cycle_weeks=rounds,barbell_step_kg=2.5,benchmarks={"bench":{"weight_kg":90,"reps":6}})

def test_advanced_eight_rounds_have_a_midblock_review():
    phases=phase_plan(8,"gain_muscle","advanced","bench")
    assert [n for n in range(1,9) if phase_for(phases,n)["kind"]=="review"]==[5,8]
    assert phase_for(phases,6)["kind"]=="strength_practice"
    assert [n for n in range(1,9) if phase_for(phase_plan(8,"gain_muscle","beginner","none"),n)["kind"]=="review"]==[8]

def test_whole_block_calendar_tracks_actual_sessions_and_off_weeks():
    p=plan(8)
    calendar_quality(p,{"kind":"7_7","anchor":TODAY.isoformat(),"sessions":3},TODAY)
    windows=p["quality"]["calendar_volume"]
    assert len(windows)==15
    assert [w["sessions"] for w in windows]==[3,0]*7+[3]
    assert sum(w["sessions"] for w in windows)==24
    assert all(w["sets_by_role"]=={} for w in windows[1::2])
    assert windows[8]["sets_by_role"]["press"]<windows[6]["sets_by_role"]["press"]
    assert windows[-1]["to"]==(TODAY+timedelta(days=104)).isoformat()

def test_rotation_never_projects_extra_sessions_after_final_assignment():
    p=plan(4)
    calendar_quality(p,{"kind":"weekly","weekdays":[0,2,4]},TODAY+timedelta(days=4))
    windows=p["quality"]["calendar_volume"]
    assert sum(w["sessions"] for w in windows)==12
    assert len(windows)==4

def test_progression_guard_uses_actual_completed_hard_movement_not_unrelated_activity():
    from backend.core.training_feedback import progression_hold
    def event(hours, exercise, effort="hard"):
        return {"at":NOW-timedelta(hours=hours),"exercise_id":exercise,"effort":effort}
    assert progression_hold(4,NOW,[event(20,4)],phase=None)=="recent_hard_hold"
    assert progression_hold(4,NOW,[event(20,5),event(49,4),event(-2,4),event(10,4,"ok")],phase=None) is None
    assert progression_hold(4,NOW,[],phase={"kind":"review"})=="phase_hold"
    assert progression_hold(4,NOW,[],phase={"kind":"calibrate"})=="phase_hold"
    assert progression_hold(4,NOW,[],phase={"kind":"build"}) is None

def test_hold_blocks_repeat_and_weight_increase_but_not_hard_recovery():
    from backend.core.training_feedback import decide
    def event(days,effort):
        return {"at":NOW-timedelta(days=days),"sets":[{"number":i,"reps":8,"weight":80,"duration":None,"effort":effort} for i in (1,2,3)]}
    hist=[event(1,"easy"),event(5,"easy")]
    assert decide("6-8",3,hist,NOW,load_step_kg=2.5)["next_target"]["weight_kg"]==82.5
    for reason in ("phase_hold","recent_hard_hold"):
        result=decide("6-8",3,hist,NOW,load_step_kg=2.5,hold_reason=reason)
        assert result["code"]==reason and result["next_target"]["weight_kg"]==80
        assert decide("6-8",3,[event(1,"hard"),event(3,"hard")],NOW,load_step_kg=2.5,hold_reason=reason)["code"]=="recovery"

def test_advanced_stock_has_distinct_supported_templates():
    import json
    from pathlib import Path
    from types import SimpleNamespace as NS
    from backend.core.programs import estimate_day_minutes,required_equipment
    data=json.loads((Path(__file__).resolve().parents[1]/"content/programs/programs.json").read_text())
    es={e.name:e for e in catalog()}
    advanced=[p for p in data if p["level"]=="advanced"]
    assert len(advanced)>=3
    assert {3,4}<={p["days_per_week"] for p in advanced}
    for p in advanced:
        assert len(p["days"])==p["days_per_week"]
        assert len({tuple((e["name"],e["sets"],str(e["reps"])) for e in d["exercises"]) for d in p["days"]})==len(p["days"])
        for d in p["days"]:
            assert len(d["exercises"])>=3 and len({e["name"] for e in d["exercises"]})==len(d["exercises"])
            assert all(e["name"] in es and 1<=e["sets"]<=4 and str(e["reps"]).lower()!="max" for e in d["exercises"])
            assert estimate_day_minutes(NS(items=[NS(**e) for e in d["exercises"]]))<=90
    p=next(p for p in advanced if "Троеборье" in p["name"])
    assert {"Приседания со штангой","Жим штанги лежа","Становая тяга"}<={d["exercises"][0]["name"] for d in p["days"]}
    dumbbell=next(p for p in advanced if "Гантели" in p["name"] and p["days_per_week"]==3)
    assert all(required_equipment(es[e["name"]])<={"Гантели","Гантель","Скамья","Собственный вес","Коврик"} for d in dumbbell["days"] for e in d["exercises"])

def test_strength_practice_changes_actual_reps_not_imaginary_weight():
    from copy import deepcopy
    from backend.core.training_phases import apply_phase
    p=plan(8)
    phase=phase_for(p["phase_plan"],6)
    assert phase["kind"]=="strength_practice"
    before=deepcopy(p["days"][0]["exercises"])
    after=apply_phase(before,phase)
    assert before[0]["reps"]=="4-6" and after[0]["reps"]=="3-5"
    assert before[0]["planned_weights"]==after[0]["planned_weights"]
    assert before[1:]==after[1:]
    assert before==p["days"][0]["exercises"]
    # Legacy phase metadata is immutable; no override applied to old saved phases.
    assert apply_phase(before,{"kind":"build","set_delta":0})==before

def test_phase_snapshot_comparison_requires_identical_rep_prescription():
    from backend.core.training_phases import comparable_prescription
    assert comparable_prescription({"sets":3,"reps":"4-6"},{"sets":3,"reps":"4-6"})
    assert not comparable_prescription({"sets":3,"reps":"3-5"},{"sets":3,"reps":"4-6"})
    assert not comparable_prescription({"sets":2,"reps":"4-6"},{"sets":3,"reps":"4-6"})

def test_muscle_dose_keeps_primary_and_secondary_separate():
    from types import SimpleNamespace as NS
    from backend.core.training_quality import calendar_quality
    p={"days":[{"exercises":[{"exercise_id":1,"source_id":"Barbell_Bench_Press_-_Medium_Grip","sets":3,"reps":"6-8"},
                              {"exercise_id":2,"source_id":"Lying_Dumbbell_Tricep_Extension","sets":2,"reps":"10-12"}]}],
       "cycle_weeks":4,"quality":{"limitations":[]}}
    rows={1:NS(primary_muscles=["chest","chest"],secondary_muscles=["triceps","chest","shoulders"]),
          2:NS(primary_muscles=["triceps"],secondary_muscles=[])}
    calendar_quality(p,{"kind":"weekly","weekdays":[0]},TODAY,catalog=rows)
    w=p["quality"]["calendar_volume"][0]
    assert w["total_working_sets"]==5
    assert w["primary_sets"]=={"chest":3,"triceps":2}
    assert w["secondary_sets"]=={"triceps":3,"shoulders":3}
    assert w["unclassified_sets"]==0

def test_missing_catalog_muscle_metadata_is_not_assumed():
    from backend.core.training_quality import calendar_quality
    p={"days":[{"exercises":[{"exercise_id":1,"source_id":"Barbell_Bench_Press_-_Medium_Grip","sets":3,"reps":"6-8"}]}],
       "cycle_weeks":4,"quality":{"limitations":[]}}
    calendar_quality(p,{"kind":"weekly","weekdays":[0]},TODAY,catalog={})
    assert p["quality"]["calendar_volume"][0]["primary_sets"]=={}
    assert p["quality"]["calendar_volume"][0]["unclassified_sets"]==3

def test_practice_round_snapshot_and_other_day_recovery_real_api(client,seeded):
    from conftest import new_user_headers,grant_pro
    from test_personal_programs import _profile
    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import Program,WorkoutLog,WorkoutSet,User
    from sqlalchemy import select
    h,other=new_user_headers(),new_user_headers();grant_pro(client,h)
    def req(method,path,headers=h,**kw):
        r=client.request(method,path,headers=headers,**kw);assert r.status_code==200,r.text;return r.json()
    uid=req("POST","/api/auth")["id"]
    oid=req("POST","/api/auth",headers=other)["id"]
    req("PUT","/api/profile",json=_profile(experience="advanced",sessions_per_week=2))
    p=req("POST","/api/programs/generate/preview",json={"goal":"gain_muscle","priority":"bench","equipment":sorted(GEAR),
          "cycle_weeks":8,"session_minutes":60,"barbell_step_kg":2.5,"benchmarks":{"bench":{"weight_kg":90,"reps":6}}})
    saved=req("POST","/api/programs",json={"name":"QA strength practice","adaptive":True,"cycle_weeks":8,
              "schedule":p["schedule"],"training_request":p["training_request"],"days":p["days"]})
    now=clock.now()
    pid=saved["id"];first=saved["days"][0]
    bench=first["exercises"][0]
    # Real server-stored prescriptions drive the accelerated journal.
    async def insert_history():
        async with SessionLocal() as s:
            for number in range(1,6):
                phase=phase_for(saved["phase_prescriptions"],number)
                for j,d in enumerate(phase["days"]):
                    at=now-timedelta(days=38-7*number+2-j)
                    snapshot=[{k:e[k] for k in ("planned_item_id","exercise_id","sets","reps","unit")} for e in d["exercises"]]
                    sets=[]
                    for e in d["exercises"]:
                        for n in range(1,e["sets"]+1):
                            sets.append(WorkoutSet(exercise_id=e["exercise_id"],planned_item_id=e["planned_item_id"],set_number=n,
                                reps=None if e["unit"]=="seconds" else 6,duration_seconds=20 if e["unit"]=="seconds" else None,
                                weight_kg=80 if e["source_id"]=="Barbell_Bench_Press_-_Medium_Grip" else 0 if e["is_bodyweight"] else 10,effort="easy"))
                    s.add(WorkoutLog(user_id=uid,program_day_id=d["id"],planned_round=number,plan_snapshot=snapshot,
                        title="Synthetic QA",started_at=at-timedelta(minutes=30),completed_at=at,sets=sets))
            await s.commit()
    client.portal.call(insert_history)
    current=next(x for x in req("GET","/api/programs") if x["id"]==pid)
    d=current["days"][0]
    assert d["planned_round"]==6 and d["exercises"][0]["reps"]=="3-5"
    lid=req("POST","/api/workout-logs",json={"program_day_id":first["id"],"planned_round":6})["id"]
    async def check_snapshot():
        async with SessionLocal() as s:
            log=await s.get(WorkoutLog,lid)
            assert log.plan_snapshot[0]["reps"]=="3-5" and log.plan_snapshot[0]["sets"]==d["exercises"][0]["sets"]
    client.portal.call(check_snapshot)
    path=f"/api/programs/{pid}/days/{first['id']}/feedback"
    feedback=req("GET",path)
    assert feedback[0]["code"]=="phase_transition"
    assert feedback[0]["next_target"]["weight_kg"]==80
    async def hard_log(owner):
        async with SessionLocal() as s:
            s.add(WorkoutLog(user_id=owner,title="Other independent training",started_at=now-timedelta(hours=5),completed_at=now-timedelta(hours=4),
                  sets=[WorkoutSet(exercise_id=bench["exercise_id"],set_number=1,reps=5,weight_kg=80,effort="hard")]))
            await s.commit()
    client.portal.call(hard_log,oid)
    assert req("GET",path)[0]["next_target"]["weight_kg"]==80
    client.portal.call(hard_log,uid)
    assert req("GET",path)[0]["next_target"] is None
    assert client.get(path,headers=other).status_code==404

def test_new_advanced_templates_seeded_and_visible(client,seeded):
    records=client.get("/api/programs").json()
    advanced=[p for p in records if p["level"]=="advanced"]
    assert len(advanced)>=3
    assert all(len(p["days"])==p["days_per_week"] for p in advanced)

def test_recent_workload_counts_distinct_actual_sets_and_windows():
    from backend.core.training_feedback import recent_workload
    def row(days,log,number,exercise=4,slot=None):
        return {"at":NOW-timedelta(days=days),"log_id":log,"exercise_id":exercise,"number":number,"planned_item_id":slot}
    rows=[row(1,1,1),row(1,1,1),row(1,1,2),row(4,2,1),row(8,3,1),row(8,3,2),row(15,4,1),row(-1,5,1),row(1,6,1,9)]
    assert recent_workload(4,NOW,rows)=={"recent_sets":3,"previous_sets":2,"recent_sessions":2,"previous_sessions":1}
    assert recent_workload(10,NOW,rows)=={"recent_sets":0,"previous_sets":0,"recent_sessions":0,"previous_sessions":0}

def test_bot_phase_projection_matches_player_reps():
    from types import SimpleNamespace as NS
    from backend.core.training_phases import project_day
    exercise=NS(source_id="Barbell_Bench_Press_-_Medium_Grip")
    day=NS(id=1,day_name="A",items=[NS(id=11,exercise_id=1,exercise=exercise,sets=3,reps="4-6",unit="reps",rest_seconds=180,notes=None,planned_weights=[80]*3)])
    phase=phase_for(phase_plan(8,"gain_muscle","advanced","bench"),6)
    projected=project_day(day,phase)
    assert projected.items[0].reps=="3-5"
    assert projected.items[0].planned_weights==[80]*3
    assert day.items[0].reps=="4-6"

def test_two_distinct_hard_exposures_in_recent_week_hold_even_after_48_hours():
    from backend.core.training_feedback import progression_hold
    rows=[{"exercise_id":4,"at":NOW-timedelta(days=d),"log_id":i,"effort":"hard"} for d,i in [(3,1),(6,2),(6,2)]]
    assert progression_hold(4,NOW,rows)=="weekly_recovery_hold"
    assert progression_hold(4,NOW,rows[1:]) is None
    assert progression_hold(4,NOW,[*rows[1:],{"exercise_id":4,"at":NOW-timedelta(days=8),"log_id":3,"effort":"hard"}]) is None
