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


def test_month_wrap_counts_the_month(client, seeded):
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


def test_empty_month_has_no_shareable_poster(client):
    h = new_user_headers()
    client.post('/api/consent', headers=h, json={'health': False})
    r = client.post('/api/story', headers=h, json={'kind': 'wrap'})
    assert r.status_code == 404

def test_selected_month_real_data_and_private_export(client):
    from datetime import datetime, timezone
    from io import BytesIO
    from PIL import Image
    from backend.database.models import User, Product, WaterIntake
    h = new_user_headers()
    client.post('/api/consent', headers=h, json={'health': False})
    uid = client.post('/api/auth', headers=h).json()['id']
    h2 = new_user_headers()
    client.post('/api/consent', headers=h2, json={'health': False})
    other = client.post('/api/auth', headers=h2).json()['id']
    h['X-Timezone'] = 'Europe/Berlin'
    async def seed():
        async with SessionLocal() as s:
            p = Product(name='Синтетический суп', kcal=0, protein_g=0, fat_g=0, carbs_g=0)
            s.add(p)
            await s.flush()
            exercise = Exercise(name='Тестовый жим', category='strength')
            s.add(exercise)
            await s.flush()
            ex = exercise.id
            # leap month, completion crosses midnight into March; unfinished record cannot be a baseline.
            def stamp(day, hour=12):
                return datetime.fromisoformat(day).replace(hour=hour, tzinfo=timezone.utc)
            for owner, started, completed, kg in [(uid,'2024-01-20','2024-01-20',50),
                    (uid,'2024-01-24',None,100), (uid,'2024-02-05','2024-02-05',60),
                    (other,'2024-02-12','2024-02-12',999), (uid,'2024-02-29','2024-03-01',200)]:
                w = WorkoutLog(user_id=owner, title='Тест', started_at=stamp(started,11), completed_at=stamp(completed) if completed else None)
                w.sets.append(WorkoutSet(exercise_id=ex, set_number=1, reps=5, weight_kg=kg))
                s.add(w)
            for owner, day, meal in [(uid,'2024-02-05','lunch'),(uid,'2024-02-05','lunch'),
                    (uid,'2024-02-06','dinner'),(other,'2024-02-09','lunch')]:
                s.add(FoodLog(user_id=owner,product_id=p.id,amount_g=100,meal_type=meal,logged_at=stamp(day)))
            s.add(WaterIntake(user_id=uid,day=date(2024,2,5),ml=1250))
            await s.commit()
    client.portal.call(seed)
    r = client.get('/api/month-wrap?month=2024-02',headers=h).json()
    assert r['month']=='2024-02' and r['complete'] and r['days']==29 and r['end']=='2024-02-29'
    assert r['workouts']==1 and r['record']['kg']==60 and r['record']['step']==10
    assert r['logged_days']==2 and r['active_days']==2 and r['strike_days']==1 and r['multi_domain_days']==1
    assert r['food_highlight']=={'names':['Синтетический суп'],'times':2,'tied':False}
    assert r['water_days']==1 and r['water_l']==1.25
    assert client.get('/api/month-wrap?month=2024-02',headers=h2).json()['workouts']==1
    assert client.get('/api/month-wrap?month=2024-02',headers=h2).json()['record'] is None
    export=client.get('/api/story/month-download?month=2024-02',headers=h)
    assert export.status_code==200 and export.headers['cache-control']=='private, no-store'
    assert Image.open(BytesIO(export.content)).size==(1080,1920)
    assert client.get('/api/story/month-download?month=2024-02').status_code==401
    issued=client.post('/api/story',headers=h,json={'kind':'wrap','month':'2024-02'}).json()
    assert '02.24' in issued['text'] and issued['format']=='png'
    assert client.get(issued['url']).content==export.content
    assert client.get('/api/story/month-download?month=2099-01',headers=h).status_code==404


def test_local_month_dst_ties_and_partial_month(client):
    from datetime import datetime, timezone
    from backend.database.models import Product
    h = new_user_headers()
    client.post('/api/consent', headers=h, json={'health':False})
    uid = client.post('/api/auth',headers=h).json()['id']
    h['X-Timezone']='Europe/Berlin'

    async def seed():
        async with SessionLocal() as s:
            products=[Product(name=n,kcal=75,protein_g=1,fat_g=2,carbs_g=3) for n in ('Яблоко','Банан')]
            s.add_all(products)
            await s.flush()
            # Midnight is 23:00 UTC on the March opening and 22:00 on April opening.
            for p,at in [(products[0],'2024-02-29T22:59:00+00:00'),(products[0],'2024-02-29T23:00:00+00:00'),
                         (products[1],'2024-03-31T21:59:00+00:00'),(products[1],'2024-03-31T22:00:00+00:00')]:
                s.add(FoodLog(user_id=uid,product_id=p.id,amount_g=100,meal_type='breakfast',logged_at=datetime.fromisoformat(at)))
            await s.commit()
    client.portal.call(seed)
    r=client.get('/api/month-wrap?month=2024-03',headers=h).json()
    assert r['days']==31 and r['logged_days']==2 and r['active_days']==2 and r['strike_days']==2 and r['multi_domain_days']==0
    assert r['food_highlight']=={'names':['Банан','Яблоко'],'times':1,'tied':True}
    assert client.get('/api/month-wrap?month=2024-02',headers=h).json()['logged_days']==1
    assert client.get('/api/month-wrap?month=2024-04',headers=h).json()['logged_days']==1
    today=datetime.now(timezone.utc).astimezone(__import__('zoneinfo').ZoneInfo('Europe/Berlin')).date()
    active=client.get('/api/month-wrap?month='+today.isoformat()[:7],headers=h).json()
    assert not active['complete'] and active['end']==today.isoformat() and active['days']==today.day
    assert client.get('/api/month-wrap?month=0000-01',headers=h).status_code==422


def test_month_media_token_lifetime_isolated_from_week_and_revoked_after_account_deletion(client):
    from backend.api import week_poster
    from backend.database.models import WaterIntake
    h = new_user_headers()
    client.post('/api/consent',headers=h,json={'health':False})
    uid = client.post('/api/auth',headers=h).json()['id']
    async def seed():
        async with SessionLocal() as s:
            s.add(WaterIntake(user_id=uid,day=date(2024,2,29),ml=250))
            await s.commit()
    client.portal.call(seed)
    previous=len(week_poster._media)
    private=client.get('/api/story/month-download?month=2024-02',headers=h)
    assert private.status_code==200 and len(week_poster._media)==previous
    assert 'nextly-month.png' in private.headers['content-disposition']
    issued=client.post('/api/story',headers=h,json={'kind':'wrap','month':'2024-02'}).json()
    url=issued['url']
    assert client.get(url).status_code==200
    assert client.get(url.replace('/month/','/week/')).status_code==404
    from pathlib import Path
    token=Path(url).stem
    t,*rest=week_poster._media[token]
    week_poster._media[token]=(t-week_poster.TTL-1,*rest)
    assert client.get(url).status_code==404
    fresh=client.post('/api/story',headers=h,json={'kind':'wrap','month':'2024-02'}).json()['url']
    assert client.delete('/api/account',headers=h).status_code==204
    assert client.get(fresh).status_code==404
