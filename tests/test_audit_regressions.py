from datetime import timedelta

from conftest import new_user_headers


def test_freeze_covers_a_day_with_zero_water(client):
    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import User, WaterIntake

    headers = new_user_headers()
    uid = client.post('/api/auth', headers=headers).json()['id']
    today = clock.today()

    async def prepare():
        async with SessionLocal() as session:
            user = await session.get(User, uid)
            user.streak_freezes = 1
            session.add_all([
                WaterIntake(user_id=uid, day=today - timedelta(days=2), ml=250),
                WaterIntake(user_id=uid, day=today - timedelta(days=1), ml=0),
                WaterIntake(user_id=uid, day=today, ml=250),
            ])
            await session.commit()

    client.portal.call(prepare)
    week = client.get('/api/week', headers=headers).json()
    assert week['streak'] == 3
    assert week['freezes'] == 0
    assert week['days'][-2]['frozen'] is True
    assert client.get('/api/week', headers=headers).json()['streak'] == 3


def test_weekly_activity_includes_habit_only_days(client):
    from backend.api.quests import monday, progress
    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import Habit, HabitCheck, User

    headers = new_user_headers()
    uid = client.post('/api/auth', headers=headers).json()['id']

    async def check():
        async with SessionLocal() as session:
            habit = Habit(user_id=uid, title='Растяжка')
            session.add(habit)
            await session.flush()
            session.add(HabitCheck(habit_id=habit.id, user_id=uid, day=clock.today()))
            await session.commit()
            user = await session.get(User, uid)
            return await progress(session, user, monday(clock.today()), clock.today())

    assert client.portal.call(check)['active_days'] == 1


def test_weekly_workouts_require_full_sessions(client, seeded):
    from backend.api.quests import monday, progress
    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import User, WorkoutLog, WorkoutSet

    headers = new_user_headers()
    uid = client.post('/api/auth', headers=headers).json()['id']
    exercise = client.get('/api/exercises').json()[0]['id']

    async def check():
        async with SessionLocal() as session:
            end = clock.local_start(clock.today()) + timedelta(hours=12)
            for minutes, sets in [(1, 1), (15, 1), (1, 3), (15, 3), (15, 3), (15, 3)]:
                workout = WorkoutLog(user_id=uid, title='Тест',
                                     started_at=end - timedelta(minutes=minutes), completed_at=end)
                session.add(workout)
                await session.flush()
                session.add_all(WorkoutSet(workout_log_id=workout.id, exercise_id=exercise,
                                          set_number=n + 1, reps=10) for n in range(sets))
            await session.commit()
            user = await session.get(User, uid)
            return await progress(session, user, monday(clock.today()), clock.today())

    assert client.portal.call(check)['workouts'] == 3
