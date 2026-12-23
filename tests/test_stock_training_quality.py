from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
def catalog():
    return {p["name"]: p for p in json.loads((ROOT / "content/programs/programs.json").read_text())}
def day_names(day):
    return {e["name"] for e in day["exercises"]}

def test_stock_beginner_no_mandatory_max_or_full_pullups():
    for day in catalog()["Full Body для новичков"]["days"]:
        assert all(str(e["reps"]).lower() != "max" and e["sets"] <= 2 for e in day["exercises"])
        assert "Подтягивания широким хватом" not in day_names(day)
        assert {"Румынская тяга", "Приседания со штангой"} <= day_names(day)

def test_first_pullup_has_assistance_each_day():
    for day in catalog()["Турник · первые подтягивания"]["days"]:
        assert "Подтягивания с резиновой петлёй" in day_names(day)
        assert "Подтягивания прямым хватом" not in day_names(day)

def test_stock_home_is_not_duplicate_and_has_hip_extension():
    p = catalog()
    start, next_plan = p["Домашняя тренировка (без инвентаря)"], p["Дом · без оборудования"]
    assert start["days"] != next_plan["days"]
    for day in start["days"]:
        assert {"Отжимания от стены", "Ягодичный мост"} <= day_names(day)
    for day in next_plan["days"]:
        assert "Ягодичный мост" in day_names(day)

def test_kettlebell_fullbody_roles_stable_each_day():
    required = {"Гоблет-приседания", "Тяга гири с пола", "Тяга гири одной рукой в наклоне", "Жим гири лёжа на полу одной рукой"}
    for day in catalog()["Гиря · всё тело"]["days"]:
        assert required <= day_names(day)
        assert all(e["sets"] <= 2 for e in day["exercises"])

def test_machine_fullbody_no_free_weights():
    es = {e["name"]: e for filename in ("exercises.json", "translated_exercises.json")
          for e in json.loads((ROOT / "content/exercises" / filename).read_text())}
    for day in catalog()["Тренажёрный зал · всё тело"]["days"]:
        assert {"Жим ногами в тренажёре", "Жим от груди в рычажном тренажёре",
                "Изолированная тяга в рычажном тренажёре", "Ягодичный мост"} <= day_names(day)
        for x in day["exercises"]:
            assert set(es[x["name"]]["equipment"]) <= {"Тренажёр", "Собственный вес", "Коврик"}

def test_no_existing_unverified_stock_changes():
    from types import SimpleNamespace as NS
    from backend.seed.program_updates import matches_stock_revision
    old = {"name":"A", "goal":"ОФП","level":"beginner","days_per_week":1,"description":"test",
           "days":[{"day_name":"A","day_order":1,"exercises":[{"name":"X","sets":2,"reps":"8","rest_seconds":60}]}]}
    item = NS(exercise_id=1,sets=2,reps="8",rest_seconds=60,notes=None,unit="reps",superset=None,position=1,planned_weights=None,load_step_kg=None)
    program = NS(name="A",goal="ОФП",level="beginner",days_per_week=1,description="test",owner_user_id=None,
                 cycle_weeks=None,training_schedule=None,strength_target=None,days=[NS(day_name="A",day_order=1,items=[item])])
    assert matches_stock_revision(program, old, {"X":1})
    item.sets=3
    assert not matches_stock_revision(program, old, {"X":1})
    item.sets=2; item.planned_weights=[20,20]
    assert not matches_stock_revision(program, old, {"X":1})
    item.planned_weights=None; program.owner_user_id=23
    assert not matches_stock_revision(program, old, {"X":1})


def test_existing_stock_revision_keeps_day_ids_and_history(client, seeded):
    from conftest import grant_pro, new_user_headers
    from datetime import datetime, timezone
    from sqlalchemy import select, delete
    from sqlalchemy.orm import selectinload
    from backend.database.db import SessionLocal
    from backend.database.models import Exercise, Program, ProgramDay, ProgramExercise, WorkoutLog
    from backend.seed.import_data import import_programs
    previous = next(x for x in json.loads((ROOT / "content/programs/stock_revision_20261222.json").read_text())
                    if x["name"] == "Гиря · всё тело")
    program = next(p for p in client.get("/api/programs").json() if p["name"] == previous["name"])
    header = new_user_headers()
    assert client.put("/api/settings", headers=header, json={"program_id":program["id"]}).status_code == 200
    log = client.post("/api/workout-logs", headers=header, json={"program_day_id":program["days"][0]["id"]}).json()
    assert log.get("id")
    async def migrate():
        async with SessionLocal() as session:
            current = await session.scalar(select(Program).where(Program.id == program["id"])
                      .options(selectinload(Program.days).selectinload(ProgramDay.items)))
            ids = dict((await session.execute(select(Exercise.name,Exercise.id).where(Exercise.owner_user_id.is_(None)))).all())
            current.description = previous["description"]
            for d, old in zip(current.days, previous["days"]):
                d.day_name=old["day_name"]; d.items.clear()
                for pos,x in enumerate(old["exercises"],1):
                    d.items.append(ProgramExercise(exercise_id=ids[x["name"]],sets=x["sets"],reps=str(x["reps"]),
                        rest_seconds=x["rest_seconds"],notes=x.get("notes"),unit=x.get("unit","reps"),
                        superset=x.get("superset"),position=pos))
            await session.flush()
            old_day_ids=[d.id for d in current.days]
            await import_programs(session)
            assert current.description == previous["description"]  # active workout not rewritten
            entry=await session.get(WorkoutLog,log["id"]); entry.completed_at=datetime.now(timezone.utc)
            await session.flush()
            current.days[0].items[0].sets+=1
            await import_programs(session)
            assert current.description == previous["description"]  # edited stock not rewritten
            current.days[0].items[0].sets-=1
            await session.flush()
            await import_programs(session)
            await session.flush()
            assert current.description == catalog()[previous["name"]]["description"]
            assert [d.id for d in current.days] == old_day_ids
            assert entry.program_day_id == old_day_ids[0]
            assert all(len(d.items)==4 for d in current.days)
            await import_programs(session)
            assert [d.id for d in current.days] == old_day_ids  # idempotent
            await session.rollback()
            await session.execute(delete(WorkoutLog).where(WorkoutLog.id==log['id']))
            await session.commit()
    client.portal.call(migrate)


def test_ppl_not_a_maximum_pullup_test_and_distinct_back_roles():
    p=catalog()["Тяни-Толкай-Ноги (PPL)"]
    pull=day_names(p["days"][1])
    assert {"Тяга верхнего блока к груди","Тяга штанги в наклоне","Тяга каната к лицу"} <= pull
    assert "Подтягивания широким хватом" not in pull
    assert "Тяга гантели в наклоне" not in pull
    assert "Подъём на носки сидя в тренажёре" in day_names(p["days"][2])


def test_legacy_entry_uses_same_audited_prescription_and_static_time(client, seeded):
    from conftest import grant_pro, new_user_headers
    h=new_user_headers()
    grant_pro(client, h)
    profile={"sex":"female","birth_year":1994,"height_cm":168,"weight_kg":68,"activity":"moderate",
             "goal":"muscle_gain","experience":"beginner","equipment":["bodyweight","dumbbells"],
             "sessions_per_week":3,"session_minutes":45}
    assert client.put("/api/profile",headers=h,json=profile).status_code==200
    preview=client.post("/api/programs/generate/preview",headers=h,json={
        "goal":"gain_muscle","priority":"none","equipment":["Гантели","Гантель"],"cycle_weeks":8})
    assert preview.status_code==200,preview.text
    legacy=client.post("/api/programs/generate",headers=h)
    assert legacy.status_code==200,legacy.text
    def prescription(p):
        return [[(x["exercise_id"],x["sets"],x["reps"],x["rest_seconds"]) for x in d["exercises"]] for d in p["days"]]
    assert prescription(legacy.json())==prescription(preview.json())
    assert [d["estimated_minutes"] for d in legacy.json()["days"]]==[d["estimated_minutes"] for d in preview.json()["days"]]
    stock=next(p for p in client.get("/api/programs").json() if p["name"]=="Гиря · всё тело")
    assert all(d["estimated_minutes"]>=20 for d in stock["days"])
