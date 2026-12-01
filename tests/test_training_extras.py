"""Exercise swaps, muscle readiness, workout history import from CSV, and teams with a weekly goal."""
import random
from datetime import UTC

from sqlalchemy import select

from tests.conftest import PROFILE, USER, make_init_data


def headers(i: int, name: str = "Егор") -> dict:
    return {"Authorization": f"tma {make_init_data({**USER, 'id': i, 'first_name': name})}"}


def lib(client, h, name: str) -> dict:
    return next(e for e in client.get("/api/exercises", headers=h).json() if e["name"] == name)


def test_alternatives_same_muscle_other_gear(client, seeded):
    h = headers(random.randint(5 * 10**9, 6 * 10**9))
    bench = lib(client, h, "Жим штанги лежа")
    alts = client.get(f"/api/exercises/{bench['id']}/alternatives", headers=h).json()
    assert 1 <= len(alts) <= 6 and bench["id"] not in [a["id"] for a in alts]
    everything = {e["id"]: e for e in client.get("/api/exercises", headers=h).json()}
    assert all("chest" in everything[a["id"]]["primary"] for a in alts)
    assert set(alts[0]["equipment"]) != set(bench["equipment"])  # the rack is taken: other equipment first
    assert client.get("/api/exercises/999999999/alternatives", headers=h).status_code == 404


def test_readiness_after_a_workout(client, seeded):
    h = headers(random.randint(5 * 10**9, 6 * 10**9))
    assert client.get("/api/muscles/readiness", headers=h).json() == {"muscles": {}}
    bench = lib(client, h, "Жим штанги лежа")
    log = client.post("/api/workout-logs", headers=h, json={"title": "Грудь"}).json()["id"]
    for n in range(1, 4):
        client.post(f"/api/workout-logs/{log}/sets", headers=h, json={"exercise_id": bench["id"], "set_number": n, "reps": 8, "weight_kg": 60})
    m = client.get("/api/muscles/readiness", headers=h).json()["muscles"]
    assert m["chest"]["ready"] < 0.1 and 40 <= m["chest"]["hours_left"] <= 48 and m["chest"]["sets"] == 3
    assert m["triceps"]["sets"] == 1.5  # a helper muscle gets half a set


STRONG = """Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps;Distance;Seconds;Notes;Workout Notes;RPE
2026-10-01 18:30:00;Push;1h;Bench Press (Barbell);1;60;10;0;0;;;
2026-10-01 18:30:00;Push;1h;Bench Press (Barbell);2;62.5;8;0;0;;;
2026-10-01 18:30:00;Push;1h;Plank;1;0;0;0;60;;;
2026-10-01 18:30:00;Push;1h;Zottman Wiggle Curl;1;10;12;0;0;;;
2026-10-03 19:00:00;Legs;1h;Squat (Barbell);1;80;5;0;0;;;
"""
HEVY = '''"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_lbs","reps","distance_miles","duration_seconds","rpe"
"Upper","5 Oct 2026, 08:00","5 Oct 2026, 09:10","","Bench Press (Barbell)",,"",0,"warmup",95,10,,,
"Upper","5 Oct 2026, 08:00","5 Oct 2026, 09:10","","Bench Press (Barbell)",,"",1,"normal",135,8,,,
'''
FORM = """Дата,Тренировка,Упражнение,Вес,Повторы
12.10.2026 10:00,Ноги,Жим штанги лежа,70,6
"""


def test_import_strong_hevy_and_russian_csv(client, seeded):
    from backend.database.db import SessionLocal
    from backend.database.models import User, WorkoutLog

    me = random.randint(5 * 10**9, 6 * 10**9)
    h = headers(me)
    r = client.post("/api/import/workouts", headers=h, json={"csv": STRONG}).json()
    assert r["workouts"] == 2 and r["sets"] == 5 and r["new_exercises"] == ["Zottman Wiggle Curl"]
    again = client.post("/api/import/workouts", headers=h, json={"csv": STRONG}).json()
    assert again["workouts"] == 0 and again["skipped_workouts"] == 2  # the same file twice adds nothing
    hevy = client.post("/api/import/workouts", headers=h, json={"csv": HEVY}).json()
    assert hevy["sets"] == 1 and hevy["skipped_rows"] == 1  # the warm-up set is left out
    assert client.post("/api/import/workouts", headers=h, json={"csv": FORM}).json()["matched"] == 1
    bench = lib(client, h, "Жим штанги лежа")
    last = client.get(f"/api/exercises/last?ids={bench['id']}", headers=h).json()[str(bench["id"])]
    assert last["sets"] == [{"reps": 6, "duration_seconds": None, "weight_kg": 70.0}]  # the latest: the Russian file
    hist = [x["weight_kg"] for x in last["history"]]
    assert 61.23 in hist and 62.5 in hist  # Hevy's 135 lb became kg; Strong's bench press matched the same exercise

    async def logs():
        async with SessionLocal() as s:
            return list(await s.scalars(select(WorkoutLog).join(User, User.id == WorkoutLog.user_id).where(User.telegram_id == me)))
    assert all(w.after and w.completed_at for w in client.portal.call(logs))  # written in afterwards: no XP, no ratings
    bad = client.post("/api/import/workouts", headers=h, json={"csv": "a,b,c\n1,2,3\n"})
    assert bad.status_code == 422 and "столбцы" in bad.json()["detail"]


def test_team_weekly_goal_and_table(client, seeded):
    from backend.api import social
    from backend.database.db import SessionLocal
    from backend.database.models import User

    ids = [random.randint(6 * 10**9, 7 * 10**9) for _ in range(3)]
    a, b, c = (headers(i, n) for i, n in zip(ids, ("Аня", "Боря", "Вера")))
    for x in (a, b, c):
        client.put("/api/profile", headers=x, json=PROFILE)

    async def befriend(x, y):
        async with SessionLocal() as s:
            me = await s.scalar(select(User).where(User.telegram_id == x))
            await social.befriend(s, await social.invite_code(s, me), y, "Друг")
    client.portal.call(befriend, ids[0], ids[1])
    boris = next(r["id"] for r in client.get("/api/friends", headers=a).json()["board"] if not r["me"])
    vera = client.get("/api/friends", headers=c).json()["board"][0]["id"]

    assert client.post("/api/teams", headers=a, json={"name": "Утро", "goal_kind": "workouts", "goal": 0}).status_code == 422
    t = client.post("/api/teams", headers=a, json={"name": "Утро", "goal_kind": "tonnage", "goal": 5000, "friend_ids": [boris, vera]}).json()
    assert [m["name"] for m in t["members"]] == ["Ты", "Боря"] and t["members"][1]["joined"] is False  # Vera isn't a friend
    tid = t["id"]
    assert client.get("/api/teams", headers=b).json()[0]["invited"] is True
    assert client.post("/api/bootstrap", headers=b).json()["invites"]["teams"] == 1  # the Home card
    client.post(f"/api/teams/{tid}/join", headers=b)
    assert client.post("/api/bootstrap", headers=b).json()["invites"]["teams"] == 0

    bench = lib(client, b, "Жим штанги лежа")
    log = client.post("/api/workout-logs", headers=b, json={"title": "Грудь"}).json()["id"]
    client.post(f"/api/workout-logs/{log}/sets", headers=b, json={"exercise_id": bench["id"], "set_number": 1, "reps": 10, "weight_kg": 50})
    client.post(f"/api/workout-logs/{log}/complete", headers=b)
    got = client.get("/api/teams", headers=a).json()[0]
    assert got["total"] == 500 and got["members"][0]["name"] == "Боря" and got["members"][0]["workouts"] == 1
    assert client.put(f"/api/teams/{tid}/goal", headers=b, json={"goal_kind": "workouts", "goal": 6}).status_code == 403
    assert client.put(f"/api/teams/{tid}/goal", headers=a, json={"goal_kind": "workouts", "goal": 6}).json()["total"] == 1
    client.post(f"/api/teams/{tid}/leave", headers=a)
    client.post(f"/api/teams/{tid}/leave", headers=b)
    assert client.get("/api/teams", headers=b).json() == []  # the last one out closes it


def test_set_effort_sleep_and_protein(client, seeded):
    h = headers(random.randint(7 * 10**9, 8 * 10**9))
    client.put("/api/profile", headers=h, json=PROFILE)
    bench = lib(client, h, "Жим штанги лежа")
    log = client.post("/api/workout-logs", headers=h, json={"title": "Грудь"}).json()["id"]
    ids = [client.post(f"/api/workout-logs/{log}/sets", headers=h, json={"exercise_id": bench["id"], "set_number": n, "reps": 8, "weight_kg": 60}).json()["id"]
           for n in (1, 2)]
    client.post(f"/api/workout-logs/{log}/effort", headers=h, json={"effort": "easy"})
    assert client.get(f"/api/exercises/last?ids={bench['id']}", headers=h).json()[str(bench["id"])]["effort"] == "easy"  # no set marks: the workout's
    client.post(f"/api/workout-logs/{log}/sets/{ids[0]}/effort", headers=h, json={"effort": "easy"})
    client.post(f"/api/workout-logs/{log}/sets/{ids[1]}/effort", headers=h, json={"effort": "hard"})
    assert client.get(f"/api/exercises/last?ids={bench['id']}", headers=h).json()[str(bench["id"])]["effort"] == "hard"  # the hardest set
    other = headers(random.randint(7 * 10**9, 8 * 10**9))
    assert client.post(f"/api/workout-logs/{log}/sets/{ids[0]}/effort", headers=other, json={"effort": "ok"}).status_code == 404

    today = client.get("/api/training/today", headers=h).json()
    assert today["short_sleep"] is False and today["protein"] == 0 and today["protein_target"] > 100
    client.post("/api/checkin", headers=h, json={"sleep": 1, "energy": 2})
    assert client.get("/api/training/today", headers=h).json()["short_sleep"] is True


def test_team_monday_results(client, seeded):
    from datetime import date, datetime, timedelta

    from sqlalchemy import update

    from backend.api.teams import team_results
    from backend.database.db import SessionLocal
    from backend.database.models import Outbox, Team, WorkoutLog

    tid = random.randint(8 * 10**9, 9 * 10**9)
    a = headers(tid, "Аня")
    client.put("/api/profile", headers=a, json=PROFILE)
    t = client.post("/api/teams", headers=a, json={"name": "Соло", "goal_kind": "workouts", "goal": 1}).json()
    log = client.post("/api/workout-logs", headers=a, json={"title": "Тяга"}).json()["id"]
    bench = lib(client, a, "Жим штанги лежа")
    client.post(f"/api/workout-logs/{log}/sets", headers=a, json={"exercise_id": bench["id"], "set_number": 1, "reps": 5, "weight_kg": 40})
    client.post(f"/api/workout-logs/{log}/complete", headers=a)

    async def move_back_a_week():  # the team and the workout were last week
        async with SessionLocal() as s:
            week = timedelta(days=7)
            await s.execute(update(Team).where(Team.id == t["id"]).values(created_at=datetime.now(UTC) - 2 * week))
            await s.execute(update(WorkoutLog).where(WorkoutLog.id == log).values(started_at=WorkoutLog.started_at - week, completed_at=WorkoutLog.completed_at - week))
            await s.commit()
            await team_results(s)
            await team_results(s)  # once a week
            team = await s.get(Team, t["id"])
            texts = list(await s.scalars(select(Outbox.text).where(Outbox.telegram_id == tid, Outbox.text.like("%Соло%"))))
            return team.results_for, texts
    results_for, texts = client.portal.call(move_back_a_week)
    monday = date.today() - timedelta(days=date.today().weekday())
    assert results_for == monday - timedelta(days=7)
    assert len(texts) == 1 and "взяла цель недели: 1 трен. из 1 трен." in texts[0] and "Больше всех — Аня" in texts[0]


def test_brief_exercise_list_and_bootstrap_extras(client, seeded):
    h = headers(random.randint(9 * 10**9, 10**10))
    client.put("/api/profile", headers=h, json=PROFILE)
    full, brief = (client.get(u, headers=h).json() for u in ("/api/exercises", "/api/exercises?brief=1"))
    assert len(full) == len(brief) and any(e["description"] for e in full) and not any(e["description"] for e in brief)
    b = client.post("/api/bootstrap?meal_type=dinner", headers=h).json()
    assert b["fasting"] == {"plan": None} and "usual" in b
    assert client.post("/api/bootstrap?meal_type=nonsense", headers=h).json()["usual"] is None
