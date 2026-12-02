from datetime import date, timedelta
from urllib.parse import quote

from sqlalchemy import select

from backend.api.wrap import default_month
from backend.core import clock
from backend.database.db import SessionLocal
from backend.database.models import Exercise, FoodLog, WorkoutLog, WorkoutSet
from conftest import PROFILE, new_user_headers


def test_default_month_is_the_last_one_in_the_first_week():
    assert default_month(date(2026, 12, 3)) == date(2026, 11, 1)
    assert default_month(date(2026, 12, 15)) == date(2026, 12, 1)
    assert default_month(date(2027, 1, 2)) == date(2026, 12, 1)


def test_month_wrap_counts_the_month(client):
    h = new_user_headers()
    client.post('/api/consent', headers=h, json={'health': False})
    client.put('/api/profile', headers=h, json=PROFILE)
    oats = client.get('/api/products/search?q=' + quote('овсянка'), headers=h).json()
    oats = (oats if isinstance(oats, list) else oats.get('items') or oats.get('products'))[0]
    client.post('/api/food-logs', headers=h, json={'product_id': oats['id'], 'amount_g': 60, 'meal_type': 'breakfast'})
    today = clock.today()
    first = today.replace(day=1)

    async def workouts():
        async with SessionLocal() as s:
            user_id = await s.scalar(select(FoodLog.user_id).order_by(FoodLog.id.desc()).limit(1))  # the one who just ate
            bench = await s.scalar(select(Exercise.id).where(Exercise.owner_user_id.is_(None)).limit(1))
            for at, kg in ((clock.local_start(first - timedelta(days=20)), 60), (clock.local_start(today) + timedelta(hours=9), 65)):
                w = WorkoutLog(user_id=user_id, title='Тренировка', started_at=at, completed_at=at + timedelta(minutes=45))
                w.sets.append(WorkoutSet(exercise_id=bench, set_number=1, reps=5, weight_kg=kg))
                s.add(w)
            await s.commit()
    client.portal.call(workouts)

    r = client.get(f'/api/month-wrap?month={first.isoformat()[:7]}', headers=h).json()
    assert r['logged_days'] == 1 and r['days'] == today.day
    assert r['workouts'] == 1 and r['minutes'] == 45 and r['tonnage'] == 325
    assert r['record']['kg'] == 65 and r['record']['step'] == 5  # 60 kg before this month
    assert r['breakfast'] == {'name': oats['name'], 'times': 1}
    assert client.get('/api/month-wrap?month=2099-01', headers=h).json() is None
    assert client.get('/api/month-wrap?month=2026-13', headers=h).status_code == 422


def test_month_wrap_story_card(client):
    h = new_user_headers()
    client.post('/api/consent', headers=h, json={'health': False})
    r = client.post('/api/story', headers=h, json={'kind': 'wrap'}).json()
    assert r['text'].startswith('Мой ') and 'тренировок' in r['text']
    png = client.get(r['url'])
    assert png.status_code == 200 and png.content[:4] == b'\x89PNG'
