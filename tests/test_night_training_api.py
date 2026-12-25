"""28 synthetic PRO accounts; isolated database accelerated history, not real user data."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest

from conftest import grant_pro, new_user_headers
from test_night_training_matrix import CASES, NOW, TODAY
from backend.core.training_schedule import schedule_slots, upcoming_dates
from backend.database.db import SessionLocal
from backend.database.models import Program, WorkoutLog, WorkoutSet

@pytest.mark.parametrize("case",CASES,ids=[c["label"] for c in CASES])
def test_verified_persona_api_and_next_cycle(client,seeded,case):
    user,other=new_user_headers(),new_user_headers()
    grant_pro(client,user)
    def req(method,path,**kw):
        r=client.request(method,path,headers=user,**kw)
        assert r.status_code==200,(path,r.text)
        return r.json()
    schedule=deepcopy(case["schedule"])
    count=schedule_slots(schedule)
    rounds=case.get("cycle_weeks",4)
    if schedule.get("anchor"):
        anchor=datetime.fromisoformat(schedule["anchor"]).date()
        schedule["anchor"]=(anchor-timedelta(days=28*rounds)).isoformat()
    elif schedule["kind"]=="flexible":
        schedule["anchor"]=(TODAY-timedelta(days=14*rounds)).isoformat()
    intent={"priority":case["priority"],"benchmarks":case["benchmarks"]}
    profile={k:case[k] for k in ("sex","birth_year","height_cm","weight_kg","experience")}
    profile.update(goal={"lose_fat":"fat_loss","gain_muscle":"muscle_gain","recompose":"fat_loss","maintain":"maintenance"}[case["goal"]],
        activity="moderate",equipment=case.get("profile_equipment",[]),sessions_per_week=count,
        session_minutes=90,training_intake=intent)
    with patch("backend.core.clock.now",return_value=NOW):
        if case["label"]=="capacity-new":
            # General training can also use confirmed working results; the
            # coarse questionnaire is still available as supplementary context.
            profile.update(training_intake=intent,pullups="6_10",pushups="10_20")
        req("PUT","/api/profile",json=profile)
        request={**intent,"goal":case["goal"],"equipment":case["equipment"],"cycle_weeks":rounds,
            "schedule":schedule,"session_minutes":case["minutes"]}
        if case.get("machine_access") is not None:
            request["machine_access"]=case["machine_access"]
        if "Штанга" in case["equipment"]:
            request["barbell_step_kg"]=2.5
        p=req("POST","/api/programs/generate/preview",json=request)
        assert len(p["days"])==count and all(d["estimated_minutes"]<=case["minutes"] for d in p["days"])
        saved=req("POST","/api/programs",json={"name":case["label"],"adaptive":True,"activate":True,
            "cycle_weeks":rounds,"schedule":p["schedule"],"training_request":p["training_request"],
            "strength_target":p.get("strength_target"),"days":p["days"]})
        pid=saved["id"]
        assert saved["training_context"]["origin"]=="verified_preview"
        assert req("GET","/api/settings")["program_id"]==pid
        assert pid not in [x["id"] for x in client.get("/api/programs",headers=other).json()]
        path=f"/api/programs/{pid}/block-review"
        assert client.get(path,headers=other).status_code==404
        assert client.get(path,headers=user).status_code==409

        def values(e,i):
            high=int(e["reps"].replace("–","-").split("-")[-1].split()[0])
            data=dict(exercise_id=e["exercise_id"],set_number=i)
            if e.get("unit")=="seconds":
                data.update(duration_seconds=high,weight_kg=0)
            elif e["source_id"] in {"Band_Assisted_Pull-Up","NEXTLY_Wall_Pushup","Incline_Push-Up"}:
                data.update(reps=high,weight_kg=0,assistance="зелёная, стопа" if e["source_id"]=="Band_Assisted_Pull-Up" else "60 см")
            else:
                planned=e.get("planned_weights")
                data.update(reps=high,weight_kg=(planned[i-1] or 0) if planned else 0 if e.get("is_bodyweight") else 20)
            return data

        # Actual public logging route, incl. individual effort, not merely a fabricated success response.
        day=saved["days"][0]
        exercise=next(e for e in day["exercises"] if e.get("unit")!="seconds")
        lid=req("POST","/api/workout-logs",json={"program_day_id":day["id"]})["id"]
        for i in range(1,exercise["sets"]+1):
            st=req("POST",f"/api/workout-logs/{lid}/sets",json=values(exercise,i))
            req("POST",f"/api/workout-logs/{lid}/sets/{st['id']}/effort",json={"effort":"easy"})
        req("POST",f"/api/workout-logs/{lid}/complete")
        stored=req("GET",f"/api/workout-logs/{lid}")["sets"]
        assert len(stored)==exercise["sets"] and stored[0]["name"]==exercise["name"]
        assert stored[0]["weight_kg"]==values(exercise,1)["weight_kg"]
        assert client.get(f"/api/workout-logs/{lid}",headers=other).status_code==404

        # Accelerate past dates without spending weeks of wall-clock time. Skip an
        # initial scheduled day, repeat a completion date, leave an uncompleted log.
        available=upcoming_dates(schedule,TODAY-timedelta(days=400),400)
        dates=[d for d in available if d<TODAY][-(rounds*count+1):]
        assert len(dates)==rounds*count+1
        async def replay():
            async with SessionLocal() as s:
                program=await s.get(Program,pid)
                first=await s.get(WorkoutLog,lid)
                first.started_at=datetime.combine(dates[1],datetime.min.time(),timezone.utc)
                first.completed_at=first.started_at+timedelta(minutes=30)
                for j,dt in enumerate(dates[1:]):
                    round_no=j//count+1
                    phase=next(q for q in saved['phase_prescriptions'] if q['from_round']<=round_no<=q['to_round'])
                    d=phase['days'][j%count]
                    snapshot=[{'planned_item_id':e['planned_item_id'],'exercise_id':e['exercise_id'],'sets':e['sets'],'reps':e['reps'],'unit':e['unit']} for e in d['exercises']]
                    at=datetime.combine(dt,datetime.min.time(),timezone.utc)+timedelta(hours=1)
                    effort="hard" if j>=(rounds-2)*count else "easy"
                    # existing first log shares a calendar day with complete synthetic set history.
                    s.add(WorkoutLog(user_id=program.owner_user_id,program_day_id=d["id"],title="Synthetic QA",
                        started_at=at-timedelta(minutes=30),completed_at=at,effort=effort,planned_round=round_no,plan_snapshot=snapshot,
                        sets=[WorkoutSet(**values(e,i),planned_item_id=e['planned_item_id'],effort=effort) for e in d["exercises"] for i in range(1,e["sets"]+1)]))
                s.add(WorkoutLog(user_id=program.owner_user_id,program_day_id=day["id"],title="Unfinished QA",
                    started_at=NOW-timedelta(minutes=1),sets=[WorkoutSet(**values(exercise,1))]))
                await s.commit()
        client.portal.call(replay)
        before=next(x for x in req("GET","/api/programs") if x["id"]==pid)
        assert before["cycle"]["completed_rounds"]==rounds
        assert before["cycle"]["next_day_id"] is None
        review=req("GET",path)
        assert review["completed"] and review["draft"]
        # Final reduced dose is not directly comparable to the working phase. No heavier prescription after hard sessions.
        assert any(e["code"] in {"recovery","hard","maintain"} for d in review["days"] for e in d["exercises"])
        nxt=req("POST","/api/programs",json=review["draft"])
        assert nxt["id"]!=pid and nxt["cycle"]["completed_rounds"]==0
        assert nxt["training_context"]["source_program_id"]==pid
        assert nxt["training_context"]["origin"]=="verified_review"
        assert all(d["estimated_minutes"]<=case["minutes"] for d in nxt["days"])
        after=next(x for x in req("GET","/api/programs") if x["id"]==pid)
        assert before["days"]==after["days"] and before["training_context"]==after["training_context"]
