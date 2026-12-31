"""Only for the disposable local negative dev account monthly story visual QA."""
import asyncio, json, os
from datetime import date, datetime, timezone, timedelta
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from sqlalchemy import select
from backend.database.db import SessionLocal
from backend.database.models import User, WorkoutLog, WorkoutSet, Exercise, Product, FoodLog, WaterIntake, HabitCheck, Habit

DB=urlparse(os.environ["DATABASE_URL"])
assert DB.hostname in ("127.0.0.1","localhost") and DB.path.endswith("_xp_preview")
BASE=os.getenv("MONTH_PREVIEW_URL","http://127.0.0.1:5191")
assert urlparse(BASE).hostname in ("127.0.0.1","localhost")
DEV=-996
def req(path,method="GET",body=None,dev=DEV):
    headers={"Authorization":f"tma dev={dev}","X-Timezone":"UTC","Content-Type":"application/json"}
    with urlopen(Request(BASE+path,headers=headers,method=method,data=json.dumps(body).encode() if body is not None else None),timeout=20) as response:
        return json.loads(response.read() or "{}")
for dev in (DEV,DEV+1):
    req("/api/auth","POST",dev=dev)
    req("/api/consent","POST",{"health":False},dev=dev)
    req("/api/profile","PUT",{"sex":"male","birth_year":1998,"height_cm":182,"weight_kg":78.4,"activity":"moderate","goal":"weight_loss"},dev=dev)
    req("/api/settings","PUT",{"theme":"dark","accent":"#a98bff"},dev=dev)
async def seed():
    async with SessionLocal() as s:
        uid=await s.scalar(select(User.id).where(User.telegram_id==DEV))
        assert uid
        if await s.scalar(select(WorkoutLog.id).where(WorkoutLog.user_id==uid).limit(1)):
            return
        today=date.today();last=today.replace(day=1)-timedelta(days=1);first=last.replace(day=1)
        ex=Exercise(name="Жим штанги лёжа (тест)",owner_user_id=uid,category="strength")
        p=Product(name="Курица с гречкой (тест)",kcal=180,protein_g=18,fat_g=4,carbs_g=20)
        alt=Product(name="Овсянка (тест)",kcal=150,protein_g=5,fat_g=4,carbs_g=25)
        h=Habit(user_id=uid,title="Тестовая привычка")
        s.add_all([ex,p,alt,h]);await s.flush()
        def stamp(d,hour=12):
            return datetime(d.year,d.month,d.day,hour,tzinfo=timezone.utc)
        for d,kg in [(first-timedelta(days=5),70),*((first+timedelta(days=j),75 if j<=14 else 77.5) for j in range(0,24,2))]:
            w=WorkoutLog(user_id=uid,title="Синтетическая тренировка",started_at=stamp(d,13),completed_at=stamp(d,14))
            w.sets.append(WorkoutSet(exercise_id=ex.id,set_number=1,reps=6,weight_kg=kg));s.add(w)
        for j in range(22):
            d=first+timedelta(days=j)
            s.add(FoodLog(user_id=uid,product_id=(p if j<14 else alt).id,amount_g=250,meal_type="lunch",logged_at=stamp(d)))
        for j in range(24):s.add(WaterIntake(user_id=uid,day=first+timedelta(days=j),ml=1800))
        s.add(WaterIntake(user_id=uid,day=today,ml=250))
        for j in range(9):s.add(HabitCheck(user_id=uid,habit_id=h.id,day=first+timedelta(days=j)))
        await s.commit()
asyncio.run(seed())
print("SYNTHETIC owner month:",(date.today().replace(day=1)-timedelta(days=1)).isoformat()[:7])
