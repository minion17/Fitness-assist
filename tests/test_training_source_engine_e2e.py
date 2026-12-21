from datetime import timedelta

from sqlalchemy import update

from backend.core import clock
from backend.database.db import SessionLocal
from backend.database.models import WorkoutLog
from conftest import new_user_headers
from test_personal_programs import _profile


def test_preview_save_log_prescribe_and_finish_without_rewriting_history(client, seeded):
    owner, other = new_user_headers(), new_user_headers()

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
    assert cycle() == {"weeks": 4, "completed_rounds": 0, "next_day_id": a}
    bench = template["days"][0]["exercises"][0]["exercise_id"]
    assert bench == template["days"][1]["exercises"][0]["exercise_id"]

    def exercise_day(day, offset, n, weight, count, effort="easy"):
        log = read("POST", "/api/workout-logs", json={"program_day_id": day})["id"]
        for i in range(1, count+1):
            s = read("POST", f"/api/workout-logs/{log}/sets", json={
                "exercise_id": bench, "set_number": i, "reps": n, "weight_kg": weight,
            })["id"]
            read("POST", f"/api/workout-logs/{log}/sets/{s}/effort", json={"effort": effort})
        read("POST", f"/api/workout-logs/{log}/complete")

        async def move():
            ended = clock.now() - timedelta(days=offset)
            async with SessionLocal() as session:
                await session.execute(update(WorkoutLog).where(WorkoutLog.id == log).values(
                    started_at=ended-timedelta(minutes=25), completed_at=ended))
                await session.commit()

        client.portal.call(move)
        return log

    old = exercise_day(a, 4, 8, 50, 3)
    assert cycle()["next_day_id"] == b
    assert saved()["strength_target"]["reached"] # observed early; remaining block stays intact
    exercise_day(b, 3, 10, 42.5, 2)
    assert cycle()["completed_rounds"] == 1
    exercise_day(a, 2, 8, 50, 3)
    exercise_day(b, 1, 7, 42.5, 2, "hard")
    def target(day):
        return next(f for f in read("GET", f"/api/programs/{pid}/days/{day}/feedback") if f["exercise_id"] == bench)
    assert target(a)["next_target"] == {"weight_kg": 52.5, "reps": [5, 5, 5]}
    assert target(b)["next_target"] == {"weight_kg": 40, "reps": [8, 8]}
    assert client.get(f"/api/programs/{pid}/days/{a}/feedback",headers=other).status_code == 404

    # Replay two prior rounds to finish the cycle; intervals between actual training slots remain distinct.
    for day, offset, n, weight, count in [(a, 12, 7, 50, 3), (b, 11, 8, 42.5, 2), (a, 10, 7, 50, 3), (b, 9, 8, 42.5, 2)]:
        exercise_day(day, offset, n, weight, count)
    assert cycle() == {"weeks": 4, "completed_rounds": 4, "next_day_id": None}
    assert all(s["weight_kg"] == 50 for s in read("GET", f"/api/workout-logs/{old}")["sets"])
