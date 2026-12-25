from datetime import timedelta

from sqlalchemy import update

from backend.core import clock
from backend.database.db import SessionLocal
from backend.database.models import WorkoutLog
from conftest import grant_pro, new_user_headers
from test_personal_programs import _profile


def test_preview_save_log_prescribe_and_finish_without_rewriting_history(client, seeded):
    owner, other = new_user_headers(), new_user_headers()
    grant_pro(client, owner)
    def read(method, path, **kwargs):
        reply = client.request(method, path, headers=owner, **kwargs)
        assert reply.status_code == 200, reply.text
        return reply.json()

    read("PUT", "/api/profile", json=_profile(sessions_per_week=2))
    template = read("POST", "/api/programs/generate/preview", json={
        "goal": "gain_muscle", "priority": "bench", "cycle_weeks": 4, "barbell_step_kg": 2.5,
        "target_reps": 8, "target_weight_kg": 50,
        "equipment": ["Штанга", "Стойки", "Скамья"],
    })
    p = read("POST", "/api/programs", json={
        "name": "QA. Проверка цикла", "adaptive": True, "cycle_weeks": template["cycle_weeks"],
        "days": [{"name": d["name"], "exercises": d["exercises"]} for d in template["days"]],
        "strength_target": template["strength_target"],
    })
    pid = p["id"]
    a, b = (d["id"] for d in p["days"])
    def saved():
        return next(x for x in read("GET", "/api/programs") if x["id"] == pid)
    def cycle():
        return saved()["cycle"]
    assert not saved()["strength_target"]["reached"]
    assert cycle() == {"weeks": 4, "completed_rounds": 0, "next_day_id": a, "completed_by_day": {str(a):0, str(b):0}}
    bench = template["days"][0]["exercises"][0]["exercise_id"]
    assert bench == template["days"][1]["exercises"][0]["exercise_id"]

    def exercise_day(day, offset, n, weight, count, effort="easy"):
        log = read("POST", "/api/workout-logs", json={"program_day_id": day})["id"]
        for i in range(1, count+1):
            s = read("POST", f"/api/workout-logs/{log}/sets", json={
                "exercise_id": bench, "set_number": i, "reps": n, "weight_kg": weight,
            })["id"]
            read("POST", f"/api/workout-logs/{log}/sets/{s}/effort", json={"effort": effort})
        # The cycle tracks all planned set slots, not just the anchor lift.
        planned=next(d for d in p["days"] if d["id"]==day)
        for item in planned["exercises"]:
            if item["exercise_id"]==bench: continue
            for i in range(1,item["sets"]+1):
                result={"duration_seconds":20} if item["unit"]=="seconds" else {"reps":8}
                read("POST",f"/api/workout-logs/{log}/sets",json={"exercise_id":item["exercise_id"],"planned_item_id":item["planned_item_id"],"set_number":i,**result})
        read("POST", f"/api/workout-logs/{log}/complete")

        async def move():
            ended = clock.now() - timedelta(days=offset)
            async with SessionLocal() as session:
                await session.execute(update(WorkoutLog).where(WorkoutLog.id == log).values(
                    started_at=ended-timedelta(minutes=25), completed_at=ended))
                await session.commit()

        client.portal.call(move)
        return log

    a_item,b_item=(d["exercises"][0] for d in template["days"])
    a_low,a_high=map(int,a_item["reps"].split("-"))
    b_low,b_high=map(int,b_item["reps"].split("-"))
    a_count,b_count=a_item["sets"],b_item["sets"]
    # Reach the measured goal on a real eight-rep set, not just a planned target.
    old = exercise_day(a, 4, max(a_high,8), 50, a_count)
    assert cycle()["next_day_id"] == b
    assert cycle()["completed_by_day"] == {str(a):1,str(b):0}
    assert saved()["strength_target"]["reached"] # observed early; remaining block stays intact
    review=read("GET",f"/api/programs/{pid}/block-review")
    assert review["goal_reached"] and review["draft"] is None
    assert review["next_intake"]=={"priority":"bench","benchmarks":{"bench":{"reps":max(a_high,8),"weight_kg":50}}}
    exercise_day(b, 3, b_high, 42.5, b_count)
    assert cycle()["completed_rounds"] == 1
    exercise_day(a, 2, a_high, 50, a_count)
    exercise_day(b, 1, max(1,b_low-1), 42.5, b_count, "hard")
    def target(day):
        return next(f for f in read("GET", f"/api/programs/{pid}/days/{day}/feedback") if f["exercise_id"] == bench)
    # The hard recent exposure on B vetoes an increase on A, even if A was easy.
    assert target(a)["code"] == "recent_hard_hold"
    assert target(a)["next_target"] == {"weight_kg": 50, "reps": [a_high]*a_count}
    assert target(b)["next_target"] == {"weight_kg": 40, "reps": [b_low]*b_count}
    assert client.get(f"/api/programs/{pid}/days/{a}/feedback",headers=other).status_code == 404

    # Replay two prior rounds to finish the cycle; intervals between actual training slots remain distinct.
    for day, offset, n, weight, count in [(a, 12, 7, 50, 3), (b, 11, 8, 42.5, 2), (a, 10, 7, 50, 3), (b, 9, 8, 42.5, 2)]:
        exercise_day(day, offset, n, weight, count)
    assert cycle() == {"weeks": 4, "completed_rounds": 4, "next_day_id": None, "completed_by_day": {str(a):4, str(b):4}}
    assert all(s["weight_kg"] == 50 for s in read("GET", f"/api/workout-logs/{old}")["sets"][:a_count])


def test_intake_survives_old_client_and_new_plan_replaces_only_preference(client, seeded):
    headers = new_user_headers()
    grant_pro(client, headers)
    def req(method, path, **kwargs):
        response = client.request(method, path, headers=headers, **kwargs)
        assert response.status_code == 200, response.text
        return response.json()
    setup = _profile(sessions_per_week=2)
    bench = {"priority":"bench", "benchmarks":{"bench":{"reps":8,"weight_kg":65}},
             "target_weight_kg":95,"target_reps":1}
    assert req("PUT","/api/profile",json={**setup,"training_intake":bench})["training_intake"]["priority"] == "bench"
    assert req("PUT","/api/profile",json=setup)["training_intake"]["benchmarks"]["bench"]["weight_kg"] == 65
    found = req("POST","/api/programs/generate/preview",json={
        **bench,"goal":"maintain","equipment":["Штанга","Стойки","Скамья"],"barbell_step_kg":2.5,
    })
    draft = {"adaptive":True,"cycle_weeks":8,"name":"Новый план","strength_target":found["strength_target"],
             "days":[{"name":d["name"],"exercises":d["exercises"]} for d in found["days"]]}
    original = req("POST","/api/programs",json=draft)
    assert original["days"][0]["exercises"][0]["planned_weights"][0] < 65
    latest = {"priority":"pushups","benchmarks":{"pushups":{"reps":12}}}
    actual = req("POST","/api/programs/generate/preview",json={**latest,"goal":"maintain","equipment":[]})
    req("POST","/api/programs",json={**draft,"training_intake":latest,"strength_target":None,
         "days":[{"name":d["name"],"exercises":d["exercises"]} for d in actual["days"]]})
    assert req("GET","/api/profile")["training_intake"]["priority"] == "pushups"
    after = next(row for row in req("GET","/api/programs") if row["id"] == original["id"])
    assert after["days"] == original["days"]


def test_band_setup_survives_journal_and_drives_feedback(client, seeded):
    h = new_user_headers()
    grant_pro(client, h)
    def req(method, path, **kwargs):
        result = client.request(method, path, headers=h, **kwargs)
        assert result.status_code == 200, result.text
        return result.json()
    req("PUT", "/api/profile", json=_profile(sessions_per_week=2))
    preview = req("POST", "/api/programs/generate/preview", json={
        "goal":"gain_muscle","priority":"first_pullup","equipment":["Турник","Резина"],"cycle_weeks":4,
    })
    program = req("POST","/api/programs",json={"adaptive":True,"cycle_weeks":4,"name":"QA band",
        "days":[{"name":d["name"],"exercises":d["exercises"]} for d in preview["days"]]})
    day = program["days"][0]
    movement = day["exercises"][0]
    assert movement["source_id"] == "Band_Assisted_Pull-Up"
    for offset in (3,1):
        log_id = req("POST","/api/workout-logs",json={"program_day_id":day["id"]})["id"]
        for i in range(1,movement["sets"]+1):
            row=req("POST",f"/api/workout-logs/{log_id}/sets",json={
                "exercise_id":movement["exercise_id"],"set_number":i,"reps":8,"weight_kg":0,"assistance":"зелёная, стопа",
            })
            assert row["record"] is None
            req("POST",f"/api/workout-logs/{log_id}/sets/{row['id']}/effort",json={"effort":"easy"})
        req("POST",f"/api/workout-logs/{log_id}/complete")
        assert req("GET", f"/api/workout-logs/{log_id}")["sets"][0]["assistance"] == "зелёная, стопа"
        async def move():
            ended=clock.now()-timedelta(days=offset)
            async with SessionLocal() as session:
                await session.execute(update(WorkoutLog).where(WorkoutLog.id==log_id).values(started_at=ended-timedelta(minutes=25),completed_at=ended))
                await session.commit()
        client.portal.call(move)
    rows=req("GET",f"/api/programs/{program['id']}/days/{day['id']}/feedback")
    row=next(r for r in rows if r["exercise_id"]==movement["exercise_id"])
    assert row["code"]=="less_assistance"
    assert row["next_target"] is None


def test_first_pullup_is_earned_only_after_unassisted_set(client, seeded):
    h=new_user_headers()
    grant_pro(client, h)
    def req(method,path,**kwargs):
        r=client.request(method,path,headers=h,**kwargs)
        assert r.status_code==200,r.text
        return r.json()
    req("PUT","/api/profile",json=_profile(sessions_per_week=2))
    plan=req("POST","/api/programs/generate/preview",json={
        "goal":"maintain","priority":"first_pullup","equipment":["Турник","Резина"],"cycle_weeks":4})
    target=plan["strength_target"]
    assert target and target["reps"]==1 and target["weight_kg"]==0
    movement=plan["days"][0]["exercises"][0]["exercise_id"]
    assert target["exercise_id"]!=movement
    program=req("POST","/api/programs",json={"adaptive":True,"cycle_weeks":4,"name":"First pullup QA",
        "strength_target":target,"days":[{"name":d["name"],"exercises":d["exercises"]} for d in plan["days"]]})
    day=program["days"][0]["id"]
    def reached():
        return next(p for p in req("GET","/api/programs") if p["id"]==program["id"])["strength_target"]["reached"]
    for eid,aid in [(movement,"зелёная, стопа"),(target["exercise_id"],None)]:
        log=req("POST","/api/workout-logs",json={"program_day_id":day})["id"]
        if aid is None:
            bad=client.post(f"/api/workout-logs/{log}/sets",headers=h,json={"exercise_id":eid,"set_number":1,"reps":1,
                "assistance":"зелёная, стопа"})
            assert bad.status_code==422
        req("POST",f"/api/workout-logs/{log}/sets",json={"exercise_id":eid,"set_number":1,"reps":1,"weight_kg":0,"assistance":aid})
        assert not reached()
        req("POST",f"/api/workout-logs/{log}/complete")
        assert reached()==(aid is None)


def test_shift_schedule_preview_save_and_missed_slots(client, seeded):
    from datetime import date as Date
    h=new_user_headers()
    grant_pro(client, h)
    def req(method,path,**kwargs):
        r=client.request(method,path,headers=h,**kwargs)
        assert r.status_code==200,r.text
        return r.json()
    req("PUT","/api/profile",json=_profile(sessions_per_week=4))
    anchor=clock.today().isoformat()
    schedule={"kind":"2_2","anchor":anchor}
    preview=req("POST","/api/programs/generate/preview",json={"goal":"maintain","priority":"none","equipment":[],"cycle_weeks":4,"schedule":schedule})
    assert len(preview["days"])==2
    assert preview["schedule_dates"][0]==anchor
    p=req("POST","/api/programs",json={"adaptive":True,"name":"График 2/2 QA","cycle_weeks":4,"schedule":preview["schedule"],
        "days":[{"name":d["name"],"exercises":d["exercises"]} for d in preview["days"]]})
    assert p["schedule"]["kind"]=="2_2"
    assert p["schedule"]["next_date"]==anchor
    day=p["days"][0]
    log=req("POST","/api/workout-logs",json={"program_day_id":day["id"]})["id"]
    req("POST",f"/api/workout-logs/{log}/sets",json={"exercise_id":day["exercises"][0]["exercise_id"],"reps":8,"set_number":1})
    req("POST",f"/api/workout-logs/{log}/complete")
    after=next(row for row in req("GET","/api/programs") if row["id"]==p["id"])
    assert after["cycle"]["next_day_id"]==p["days"][0]["id"]
    assert after["cycle"]["partial_sessions"]==1
    assert after["schedule"]["next_date"]==(Date.fromisoformat(anchor)+timedelta(days=4)).isoformat()
    moved_anchor=(Date.fromisoformat(anchor)+timedelta(days=3)).isoformat()
    moved=req("PUT",f"/api/programs/{p['id']}/schedule",json={"kind":"2_2","anchor":moved_anchor})
    assert moved["schedule"]["next_date"]==moved_anchor
    assert moved["cycle"]==after["cycle"] and moved["days"]==after["days"]
    assert req("GET",f"/api/workout-logs/{log}")["sets"][0]["reps"]==8
    refused=client.put(f"/api/programs/{p['id']}/schedule",headers=h,json={"kind":"7_7","anchor":anchor,"sessions":3})
    assert refused.status_code==422
    other=client.put(f"/api/programs/{p['id']}/schedule",headers=new_user_headers(),json={"kind":"2_2","anchor":anchor})
    assert other.status_code==404

    invalid=client.post("/api/programs/generate/preview",headers=h,json={"goal":"maintain","priority":"none","equipment":[],"schedule":{"kind":"7_7","sessions":3}})
    assert invalid.status_code==422


def test_rotating_schedule_controls_bot_not_old_weekdays(client, seeded):
    from datetime import datetime, timezone
    from sqlalchemy import select
    from backend.database.models import User, Profile, Program
    from backend.core.training_schedule import training_due
    from backend.bot.chat import next_workout, today_text
    from unittest.mock import patch
    h=new_user_headers()
    grant_pro(client, h)
    def req(method,path,**kwargs):
        r=client.request(method,path,headers=h,**kwargs)
        assert r.status_code==200,r.text
        return r.json()
    # 21 Dec 2026 Monday first rest day; Tuesday is work/rest schedule's second free day,
    # not a scheduled training date, despite the previous questionnaire saying Tuesday.
    req("PUT","/api/profile",json=_profile(training_days=[1,3],sessions_per_week=2))
    preview=req("POST","/api/programs/generate/preview",json={"goal":"maintain","priority":"none","equipment":[],"cycle_weeks":4,
        "schedule":{"kind":"2_2","anchor":"2026-12-21"}})
    p=req("POST","/api/programs",json={"adaptive":True,"name":"QA bot shift","cycle_weeks":4,"schedule":preview["schedule"],
        "days":[{"name":d["name"],"exercises":d["exercises"]} for d in preview["days"]]})
    req("PUT","/api/settings",json={"program_id":p["id"]})
    async def check():
        async with SessionLocal() as session:
            user=await session.scalar(select(User).where(User.program_id==p["id"]))
            profile=await session.get(Profile,user.id)
            program=await session.get(Program,p["id"])
            program.training_assignment_state={"since":"2026-12-21","started_on":"2026-12-21","events":[]}
            await session.commit()
            assert not await training_due(session,user,profile,datetime(2026,12,22,9,tzinfo=timezone.utc))
            assert await training_due(session,user,profile,datetime(2026,12,25,9,tzinfo=timezone.utc))
            assert (await next_workout(session,user,profile)).id == p["days"][0]["id"]
            with patch("backend.core.clock.now", return_value=datetime(2026,12,22,9,tzinfo=timezone.utc)):
                message,_=await today_text(session,user,profile)
                assert "Сегодня день тренировки" not in message
    client.portal.call(check)


def test_regressed_pushup_and_dip_targets_can_be_saved_and_measured(client, seeded):
    for priority,gear,strict in [("pushups",[],"Pushups"),("dips",["Брусья"],"Parallel_Bar_Dip")]:
        h=new_user_headers()
        grant_pro(client, h)
        def req(method,path,**kw):
            r=client.request(method,path,headers=h,**kw)
            assert r.status_code==200,r.text
            return r.json()
        req("PUT","/api/profile",json=_profile(sessions_per_week=2))
        intent={"priority":priority,"benchmarks":{priority:{"reps":0,"mode":"bodyweight"}},"target_reps":5}
        preview=req("POST","/api/programs/generate/preview",json={**intent,"goal":"maintain","equipment":gear})
        target=preview["strength_target"]
        exercise=next(e for e in req("GET","/api/exercises") if e["id"]==target["exercise_id"])
        assert exercise["source_id"]==strict
        p=req("POST","/api/programs",json={"name":"QA","adaptive":True,"cycle_weeks":4,"training_intake":intent,
             "strength_target":target,"days":[{"name":d["name"],"exercises":d["exercises"]} for d in preview["days"]]})
        assert p["strength_target"]["reached"] is False
        log=req("POST","/api/workout-logs",json={"program_day_id":p["days"][0]["id"]})["id"]
        req("POST",f"/api/workout-logs/{log}/sets",json={"exercise_id":target["exercise_id"],"reps":5,"set_number":1,"weight_kg":0})
        req("POST",f"/api/workout-logs/{log}/complete")
        after=next(p2 for p2 in req("GET","/api/programs") if p2["id"]==p["id"])
        assert after["strength_target"]["reached"]
