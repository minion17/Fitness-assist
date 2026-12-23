from datetime import datetime,timedelta,timezone
from sqlalchemy import select
from conftest import grant_pro, new_user_headers
from backend.database.db import SessionLocal
from backend.database.models import Program, WorkoutLog, WorkoutSet


def test_completed_block_review_is_read_only_and_next_save_keeps_history(client, seeded):
    owner,other=new_user_headers(),new_user_headers()
    grant_pro(client, owner)
    exercise=next(e for e in client.get('/api/exercises').json() if "Штанга" in e["equipment"] and not e["is_bodyweight"] and "жим" in e["name"].lower() and not set(e["equipment"]) & {"Резина","Эспандер"})
    item=dict(exercise_id=exercise["id"],sets=2,reps="6-8",rest_seconds=120,load_step_kg=2.5,planned_weights=[40,40])
    data=dict(name="Блок",adaptive=True,cycle_weeks=4,schedule={"kind":"flexible","sessions":2},
              strength_target={"exercise_id":exercise["id"],"reps":1,"weight_kg":100},
              days=[dict(name=n,exercises=[item]) for n in ["A","B"]])
    response=client.post('/api/programs',headers=owner,json=data)
    assert response.status_code==200,response.text
    program=response.json();pid=program["id"];ids=[d["id"] for d in program["days"]]
    path=f"/api/programs/{pid}/block-review"
    assert client.get(path,headers=other).status_code==404
    assert client.get(path,headers=owner).status_code==409

    async def record():
        async with SessionLocal() as s:
            p=await s.get(Program,pid)
            now=datetime.now(timezone.utc)
            for j in range(8):
                at=now-timedelta(days=16-j*2)
                log=WorkoutLog(user_id=p.owner_user_id,program_day_id=ids[j%2],title="QA",started_at=at-timedelta(minutes=30),completed_at=at,effort="easy",
                    sets=[WorkoutSet(exercise_id=exercise["id"],set_number=i,reps=8,weight_kg=50 if j<4 else 60,effort="easy") for i in (1,2)])
                s.add(log)
            await s.commit()
    client.portal.call(record)
    result=client.get(path,headers=owner)
    assert result.status_code==200,result.text
    r=result.json()
    assert r["completed"] and not r["goal_reached"]
    assert r["days"][0]["exercises"][0]["trend"]=="more_weight"
    draft=r["draft"]
    assert draft["strength_target"]==data["strength_target"]
    assert {k:v for k,v in draft["schedule"].items() if k not in {"not_before","anchor"}}==data["schedule"]
    assert draft["schedule"]["anchor"]==program["schedule"]["anchor"]
    assert draft["schedule"]["not_before"] == result.json()["next_date"]
    assert draft["days"][1]["exercises"][0]["planned_weights"]==[62.5,62.5]
    old_count=len(client.get('/api/programs',headers=owner).json())
    assert client.get(path,headers=owner).status_code==200
    assert len(client.get('/api/programs',headers=owner).json())==old_count
    import copy
    tampered=copy.deepcopy(draft)
    tampered["days"][0]["exercises"][0]["planned_weights"]=[250]*tampered["days"][0]["exercises"][0]["sets"]
    denied=client.post('/api/programs',headers=owner,json=tampered)
    assert denied.status_code==409,denied.text
    new=client.post('/api/programs',headers=owner,json=draft)
    assert new.status_code==200,new.text
    assert new.json()["id"]!=pid
    assert new.json()["cycle"]["completed_rounds"]==0
    assert new.json()["training_context"]["source_program_id"]==pid
    again=client.post('/api/programs',headers=owner,json=draft)
    assert again.status_code==200 and again.json()["id"]==new.json()["id"]
    old=next(p for p in client.get('/api/programs',headers=owner).json() if p["id"]==pid)
    assert old["cycle"]["next_day_id"] is None and old["days"][0]["id"]==ids[0]
