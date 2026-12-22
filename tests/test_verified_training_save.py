"""An adaptive preview is not permission to save a forged prescription."""
from copy import deepcopy
from conftest import new_user_headers
from test_personal_programs import _profile

def test_preview_save_is_regenerated_server_side_and_auditable(client,seeded):
    h=new_user_headers()
    def req(method,path,**kw):
        r=client.request(method,path,headers=h,**kw)
        assert r.status_code==200,r.text
        return r.json()
    req("PUT","/api/profile",json=_profile(experience="advanced",sessions_per_week=3))
    intent={"priority":"bench","benchmarks":{"bench":{"reps":8,"weight_kg":75}},"target_reps":1,"target_weight_kg":100}
    request={**intent,"goal":"gain_muscle","equipment":["Штанга","Скамья","Стойки"],"cycle_weeks":4,"barbell_step_kg":2.5}
    p=req("POST","/api/programs/generate/preview",json=request)
    draft={"name":"Проверенный план","adaptive":True,"cycle_weeks":p["cycle_weeks"],"schedule":p["schedule"],
        "training_intake":intent,"training_request":p["training_request"],"strength_target":p["strength_target"],
        "days":[{"name":d["name"],"exercises":d["exercises"]} for d in p["days"]]}
    for change in ("weight","sets","equipment","schedule"):
        broken=deepcopy(draft)
        if change=="weight":broken["days"][0]["exercises"][0]["planned_weights"]=[100]*broken["days"][0]["exercises"][0]["sets"]
        elif change=="sets":broken["days"][0]["exercises"][0]["sets"]=1;broken["days"][0]["exercises"][0]["planned_weights"]=[50]
        elif change=="equipment":broken["training_request"]["equipment"]=["Штанга"]
        else:broken["schedule"]={"kind":"flexible","sessions":3}
        r=client.post("/api/programs",headers=h,json=broken)
        assert r.status_code in (409,422),(change,r.text)
    saved=req("POST","/api/programs",json=draft)
    assert saved["level"]=="advanced"
    assert saved["training_context"]["origin"]=="verified_preview"
    assert saved["training_context"]["request"]["equipment"]==request["equipment"]
    assert saved["training_context"]["request"]["priority"]=="bench"
    assert saved["description"]
    first=saved["days"][0]
    feedback=req("GET",f"/api/programs/{saved['id']}/days/{first['id']}/feedback")
    anchor=first["exercises"][0]
    assert anchor["planned_weights"] and all(w>0 for w in anchor["planned_weights"])
    assert next(f for f in feedback if f["exercise_id"]==anchor["exercise_id"])["code"]=="initial_confirmed"
    assert saved["training_context"]["quality"]["status"] in {"ready_to_review","calibration","limited"}
    other=new_user_headers()
    assert saved["id"] not in [p["id"] for p in client.get("/api/programs",headers=other).json()]
    # New questionnaire/goal cannot re-label an already saved program.
    req("PUT","/api/profile",json=_profile(experience="beginner",sessions_per_week=2))
    old=next(p for p in req("GET","/api/programs") if p["id"]==saved["id"])
    assert old["training_context"]==saved["training_context"]

def test_unverified_legacy_plan_not_labeled_a_checked_engine_output(client,seeded):
    h=new_user_headers()
    ex=client.get("/api/exercises").json()[0]
    item={"exercise_id":ex["id"],"sets":2,"reps":"8","rest_seconds":90}
    data={"adaptive":True,"name":"Прежний клиент","cycle_weeks":4,"days":[{"name":"A","exercises":[item]},{"name":"B","exercises":[item]}]}
    r=client.post("/api/programs",headers=h,json=data)
    assert r.status_code==200,r.text
    assert r.json()["training_context"]=={"origin":"legacy_unverified"}


def test_adaptive_reminder_poster_uses_actual_calendar_and_app_estimate(client,seeded):
    from datetime import date,datetime,timezone
    from sqlalchemy import select
    from backend.database.db import SessionLocal
    from backend.database.models import User,Profile
    from backend.bot.reminders import workout_card
    from backend.core.training_schedule import training_due
    from unittest.mock import patch
    h=new_user_headers()
    def req(method,path,**kw):
        r=client.request(method,path,headers=h,**kw)
        assert r.status_code==200,r.text
        return r.json()
    req("PUT","/api/profile",json=_profile(experience="beginner",sessions_per_week=2,training_days=[1,3]))
    p=req("POST","/api/programs/generate/preview",json={"goal":"maintain","priority":"none","equipment":[],
                "cycle_weeks":4,"schedule":{"kind":"7_7","anchor":"2026-12-21","sessions":3}})
    saved=req("POST","/api/programs",json={"adaptive":True,"name":"QA напоминание","cycle_weeks":4,
                "training_request":p["training_request"],"schedule":p["schedule"],"days":p["days"]})
    req("PUT","/api/settings",json={"program_id":saved["id"]})
    async def check():
        async with SessionLocal() as session:
            user=await session.scalar(select(User).where(User.program_id==saved["id"]))
            profile=await session.get(Profile,user.id)
            with patch("backend.core.clock.now",return_value=datetime(2026,12,21,9,tzinfo=timezone.utc)):
                assert await training_due(session,user,profile,datetime(2026,12,21,9,tzinfo=timezone.utc))
                card=await workout_card(session,user,profile,date(2026,12,21))
                assert card.args[1]==3 and card.args[2]==saved["days"][0]["estimated_minutes"]
                assert card.args[4]==saved["days"][0]["day_name"]
                assert card().startswith(b"\xff\xd8")
            assert not await training_due(session,user,profile,datetime(2026,12,28,9,tzinfo=timezone.utc))
            card=await workout_card(session,user,profile,date(2026,12,28))
            assert card.args[1]==0
    client.portal.call(check)


def test_maintenance_context_survives_profile_change_and_controls_feedback(client,seeded):
    from datetime import timedelta
    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import WorkoutLog
    from sqlalchemy import update
    h=new_user_headers()
    def req(method,path,**kw):
        r=client.request(method,path,headers=h,**kw)
        assert r.status_code==200,r.text
        return r.json()
    req("PUT","/api/profile",json=_profile(experience="advanced",sessions_per_week=2,goal="maintenance",pushups="gt20",equipment=["bodyweight"]))
    p=req("POST","/api/programs/generate/preview",json={"goal":"maintain","priority":"none","equipment":[],"cycle_weeks":4})
    saved=req("POST","/api/programs",json={"name":"QA поддержание","adaptive":True,"cycle_weeks":4,
            "schedule":p["schedule"],"training_request":p["training_request"],"days":p["days"]})
    day=saved["days"][0]; item=next(x for x in day["exercises"] if x["source_id"]=="Pushups")
    high=int(item["reps"].split("-")[-1])
    for offset in (4,1):
        log=req("POST","/api/workout-logs",json={"program_day_id":day["id"]})["id"]
        for i in range(1,item["sets"]+1):
            s=req("POST",f"/api/workout-logs/{log}/sets",json={"exercise_id":item["exercise_id"],"set_number":i,"reps":high})
            req("POST",f"/api/workout-logs/{log}/sets/{s['id']}/effort",json={"effort":"easy"})
        req("POST",f"/api/workout-logs/{log}/complete")
        async def move():
            ended=clock.now()-timedelta(days=offset)
            async with SessionLocal() as session:
                await session.execute(update(WorkoutLog).where(WorkoutLog.id==log).values(started_at=ended-timedelta(minutes=20),completed_at=ended))
                await session.commit()
        client.portal.call(move)
    req("PUT","/api/profile",json=_profile(goal="muscle_gain",experience="advanced",sessions_per_week=2))
    feedback=req("GET",f"/api/programs/{saved['id']}/days/{day['id']}/feedback")
    result=next(x for x in feedback if x["exercise_id"]==item["exercise_id"])
    assert result["code"]=="maintain"
    assert result["next_target"]["reps"]==[high]*item["sets"]
