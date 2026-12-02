from backend.core.strength import level, thresholds


def test_thresholds_follow_the_table_and_interpolate():
    assert thresholds("bench", "male", 80) == [54, 74, 90, 109, 143]
    assert thresholds("bench", "male", 82.5) == [56, 76.5, 93, 112.5, 147]
    assert thresholds("deadlift", "female", 30) == thresholds("deadlift", "female", 40)  # beyond the table: its end
    assert thresholds("ohp", "male", 200) == [44, 64, 76, 92, 121]


def test_level_and_percentile():
    assert level("bench", "male", 80, 90) == {"level": 3, "label": "Средний", "percentile": 50, "next": {"label": "Продвинутый", "kg": 109}}
    assert level("bench", "male", 80, 30)["level"] == 0 and level("bench", "male", 80, 30)["percentile"] == 3
    mid = level("squat", "female", 60, 57.5)  # halfway from novice (48) to intermediate (67)
    assert mid["label"] == "Любитель" and mid["percentile"] == 38
    top = level("deadlift", "male", 80, 260)
    assert top["level"] == 5 and top["next"] is None and top["percentile"] == 99


def test_strength_endpoint_uses_the_best_set_of_each_main_lift(client):
    import json
    from datetime import timedelta
    from urllib.parse import parse_qs

    from sqlalchemy import select

    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import Exercise, User, WorkoutLog, WorkoutSet
    from conftest import PROFILE, new_user_headers

    h = new_user_headers()
    client.post('/api/consent', headers=h, json={'health': False})
    assert client.get('/api/strength', headers=h).json() == []  # no profile yet
    client.put('/api/profile', headers=h, json={**PROFILE, 'sex': 'male', 'weight_kg': 80})

    async def lift():
        async with SessionLocal() as s:
            tg_id = json.loads(parse_qs(h['Authorization'][4:])['user'][0])['id']
            uid = await s.scalar(select(User.id).where(User.telegram_id == tg_id))
            bench = await s.scalar(select(Exercise.id).where(Exercise.source_id == 'Barbell_Bench_Press_-_Medium_Grip', Exercise.owner_user_id.is_(None)))
            from backend.core.strength import LIFTS
            curl = await s.scalar(select(Exercise.id).where(Exercise.source_id.is_not(None), Exercise.source_id.not_in([i for ids, _ in LIFTS.values() for i in ids])).limit(1))
            at = clock.local_start(clock.today()) + timedelta(hours=8)
            w = WorkoutLog(user_id=uid, title='Жим', started_at=at, completed_at=at + timedelta(hours=1))
            for n, (ex, kg, reps) in enumerate([(bench, 80, 5), (bench, 85, 1), (bench, 60, 15), (curl, 200, 5)], 1):
                w.sets.append(WorkoutSet(exercise_id=ex, set_number=n, weight_kg=kg, reps=reps))
            s.add(w)
            await s.commit()
    client.portal.call(lift)
    [bench] = client.get('/api/strength', headers=h).json()
    assert bench['lift'] == 'bench' and bench['one_rm'] == 93.3  # 80 × 5 beats a single at 85; 15 reps don't count
    assert bench['label'] == 'Средний' and bench['next'] == {'label': 'Продвинутый', 'kg': 109}
