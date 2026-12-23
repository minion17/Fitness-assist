from datetime import datetime,timedelta,timezone
import pytest
from test_training_intent import catalog,profile
from backend.core.training_intent import build_preview,IntentError
from backend.core.training_feedback import decide
from backend.core.training_block_review import review_item

NOW=datetime(2026,12,22,tzinfo=timezone.utc)
def events(a="50 см",b="50 см",effort="easy"):
    return [{"at":NOW-timedelta(days=d),"sets":[{"number":i,"reps":8,"weight":0,"duration":None,"effort":effort,"assistance":label} for i in (1,2)]}
        for d,label in [(1,a),(3,b)]]
def preview(mode,reps,gear=()):
    return build_preview(profile("beginner",2,45),catalog(),goal="gain_muscle",priority="pushups",equipment=set(gear),
                         benchmarks={"pushups":{"reps":reps,"mode":mode}},target_reps=10)

def test_wall_performance_is_not_floor_performance():
    p=preview("wall",15)
    assert all(d["exercises"][0]["source_id"]=="NEXTLY_Wall_Pushup" for d in p["days"])
    assert next(e for e in catalog() if e.id==p["strength_target"]["exercise_id"]).source_id=="Pushups"

def test_incline_performance_needs_confirmed_stable_support():
    with pytest.raises(IntentError,match="опор"):
        preview("incline",8)
    p=preview("incline",8,("Платформа",))
    assert all(d["exercises"][0]["source_id"]=="Incline_Push-Up" for d in p["days"])
    assert next(e for e in catalog() if e.id==p["strength_target"]["exercise_id"]).source_id=="Pushups"

def test_bodyweight_support_change_requires_comparable_geometry():
    assert decide("5-8",2,events(None,None),NOW,skill_stage="wall")["code"]=="support_unknown"
    assert decide("5-8",2,events("50 см","40 см"),NOW,skill_stage="wall")["code"]=="hold"
    r=decide("5-8",2,events(),NOW,skill_stage="wall")
    assert r["code"]=="skill_progression" and r["next_target"] is None and "опор" in r["message"]
    r=decide("5-8",2,events("60 см","60 см"),NOW,skill_stage="incline")
    assert r["code"]=="skill_progression" and r["next_target"] is None and "ниже" in r["message"]

def test_block_reviews_geometry_without_auto_increasing_difficulty():
    item={"exercise_id":1,"name":"Отжимания от стены","source_id":"NEXTLY_Wall_Pushup","sets":2,"reps":"5-8",
          "rest_seconds":90,"unit":"reps","is_bodyweight":True,"equipment":["Собственный вес"]}
    r=review_item(item,events(),NOW,decide)
    assert r["code"]=="skill_progression"
    assert r["draft"]["exercise_id"]==1 and r["draft"]["planned_weights"] is None
    r=review_item(item,events("50 см","30 см"),NOW,decide)
    assert r["trend"]=="not_comparable" and r["code"]=="hold"


def test_support_progress_roundtrip_and_next_plan_keeps_old_history(client,seeded):
    from conftest import grant_pro, new_user_headers
    from test_personal_programs import _profile
    from sqlalchemy import update
    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import WorkoutLog
    h=new_user_headers()
    grant_pro(client, h)
    def req(method,path,**kw):
        r=client.request(method,path,headers=h,**kw)
        assert r.status_code==200,r.text
        return r.json()
    req("PUT","/api/profile",json=_profile(experience="beginner",sessions_per_week=2,session_minutes=45,equipment=["bodyweight"]))
    def build(mode,gear,reps):
        intent={"priority":"pushups","benchmarks":{"pushups":{"mode":mode,"reps":reps}},"target_reps":10}
        p=req("POST","/api/programs/generate/preview",json={**intent,"goal":"gain_muscle","equipment":gear,"cycle_weeks":4})
        return req("POST","/api/programs",json={"name":"QA Отжимания","adaptive":True,"cycle_weeks":4,"schedule":p["schedule"],"strength_target":p["strength_target"],"training_intake":intent,
                        "days":[{"name":d["name"],"exercises":d["exercises"]} for d in p["days"]]})
    wall=build("wall",[],15)
    d=wall["days"][0]; item=d["exercises"][0]
    assert item["source_id"]=="NEXTLY_Wall_Pushup"
    logids=[]
    for offset,cm in [(4,"50"),(2,"50 см")]:
        log=req("POST","/api/workout-logs",json={"program_day_id":d["id"]})["id"]
        logids.append(log)
        malformed=client.post(f"/api/workout-logs/{log}/sets",headers=h,json={"exercise_id":item["exercise_id"],"set_number":1,"reps":12,"assistance":"плохая опора"})
        assert malformed.status_code==422
        for i in range(1,item["sets"]+1):
            s=req("POST",f"/api/workout-logs/{log}/sets",json={"exercise_id":item["exercise_id"],"set_number":i,"reps":12,"assistance":cm})
            assert s["record"] is None
            req("POST",f"/api/workout-logs/{log}/sets/{s['id']}/effort",json={"effort":"easy"})
        req("POST",f"/api/workout-logs/{log}/complete")
        async def move():
            ended=clock.now()-timedelta(days=offset)
            async with SessionLocal() as session:
                await session.execute(update(WorkoutLog).where(WorkoutLog.id==log).values(started_at=ended-timedelta(minutes=25),completed_at=ended))
                await session.commit()
        client.portal.call(move)
    feedback=req("GET",f"/api/programs/{wall['id']}/days/{d['id']}/feedback")
    assert next(x for x in feedback if x["exercise_id"]==item["exercise_id"])["code"]=="skill_progression"
    assert all(x["assistance"]=="50 см" for x in req("GET",f"/api/workout-logs/{logids[0]}")["sets"])
    assert not next(p for p in req("GET","/api/programs") if p["id"]==wall["id"])["strength_target"]["reached"]
    incline=build("incline",["Платформа"],8)
    assert incline["days"][0]["exercises"][0]["source_id"]=="Incline_Push-Up"
    assert incline["strength_target"]["exercise_id"]==wall["strength_target"]["exercise_id"]
    assert incline["id"]!=wall["id"]
    assert req("GET",f"/api/workout-logs/{logids[0]}")["sets"][0]["assistance"]=="50 см"
    assert all(e["id"]!=item["exercise_id"] for e in req("GET","/api/stats")["exercises"])
