"""Real API + PostgreSQL acceptance tests for the gated economy preview."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import uuid4
import pytest
from sqlalchemy import select, update, func
from conftest import new_user_headers, long_workout
from test_shop import person

@pytest.fixture
def v2(monkeypatch):
    from backend.core.config import settings
    if hasattr(settings, 'economy_v2'): monkeypatch.setattr(settings, 'economy_v2', True)

def activate(c,h):
    r=c.post('/api/economy/activate',headers=h)
    assert r.status_code==200, r.text
    return r.json()

def state(c,h):
    r=c.get('/api/economy',headers=h);assert r.status_code==200,r.text;return r.json()

def water(c,h,delta):
    r=c.post('/api/water',headers=h,json={'delta_ml':delta}); assert r.status_code==200,r.text;return r.json()

def test_legacy_activation_preserves_level_rights_and_currency_once(client,v2):
    from backend.database.db import SessionLocal
    from backend.database.models import User, Purchase
    h,uid=person(client,1500)
    async def seed_legacy():
        async with SessionLocal() as s:
            await s.execute(update(User).where(User.id==uid).values(xp_spent=1000,name_style='flame'))
            s.add(Purchase(user_id=uid,code='flame',price=1000));await s.commit()
    client.portal.call(seed_legacy)
    p=activate(client,h);assert (p['xp'],p['level'],p['available'],p['pending'])==(1500,7,25,0)
    assert p['active_nick']=='flame' and any(x['code']=='flame' and x['owned'] for x in p['items'])
    assert activate(client,h)['available']==25
    assert client.post('/api/shop/buy',headers=h,json={'code':'freeze'}).status_code==409
    assert client.post('/api/shop/wear',headers=h,json={'code':None}).status_code==409

def test_water_and_habits_cap_reversal_pending_and_retry(client,v2):
    h=new_user_headers();assert activate(client,h)['available']==5
    ids=[client.post('/api/habits',headers=h,json={'title':t}).json()[-1]['id'] for t in ('Read','Walk')]
    water(client,h,1000);assert water(client,h,1000)['xp_awarded']==10
    def tick(i,done=True):return client.post(f'/api/habits/{i}/check?with_xp=true',headers=h,json={'done':done}).json()
    assert tick(ids[0])['xp_awarded']==0
    assert tick(ids[1])['xp_awarded']==15
    assert tick(ids[1])['xp_awarded']==0
    p=state(client,h);assert (p['xp'],p['today_xp'],p['available'],p['pending'])==(25,25,5,2)
    assert water(client,h,-250)['xp_revoked']==10
    p=state(client,h);assert (p['xp'],p['pending'])==(15,0)
    assert water(client,h,250)['xp_awarded']==10
    assert state(client,h)['pending']==2
    assert tick(ids[1],False)['xp_revoked']==15
    assert state(client,h)['today_xp']==10
    assert tick(ids[1])['xp_awarded']==15
    assert state(client,h)['xp']==25 and state(client,h)['pending']==2

def test_actual_five_domains_and_cap(client,v2,seeded):
    from backend.database.db import SessionLocal
    from backend.database.models import Product, Exercise
    h=new_user_headers();activate(client,h)
    w=client.post('/api/workout-logs',headers=h,json={'title':'Тестовая тренировка'}).json()
    async def ids():
        async with SessionLocal() as s:return (await s.scalar(select(Product.id).where(Product.owner_user_id.is_(None)).limit(1)),await s.scalar(select(Exercise.id).where(Exercise.owner_user_id.is_(None)).limit(1)))
    pid,eid=client.portal.call(ids)
    for i in range(1,4): assert client.post(f"/api/workout-logs/{w['id']}/sets",headers=h,json={'exercise_id':eid,'set_number':i,'weight_kg':15,'reps':10}).status_code==200
    long_workout(client,w['id']);r=client.post(f"/api/workout-logs/{w['id']}/complete",headers=h);assert r.status_code==200,r.text;assert r.json()['xp_awarded']==30
    assert client.post(f"/api/workout-logs/{w['id']}/complete",headers=h).json()['xp_awarded']==0
    assert client.post('/api/economy/complete-diary',headers=h).status_code==422
    food=client.post('/api/food-logs',headers=h,json={'product_id':pid,'amount_g':100,'meal_type':'breakfast'});assert food.status_code==200,food.text
    assert food.json()['xp_awarded']==0
    assert client.post('/api/economy/complete-diary',headers=h).status_code==200
    assert client.post('/api/economy/complete-diary',headers=h).status_code==200
    assert client.post('/api/checkin',headers=h,json={'sleep':1,'quality':1,'energy':1}).status_code==200
    habit=client.post('/api/habits',headers=h,json={'title':'Read'}).json()[0]['id'];assert client.post(f'/api/habits/{habit}/check',headers=h,json={'done':True}).status_code==200
    water(client,h,1000);water(client,h,1000)
    p=state(client,h);assert (p['xp'],p['today_xp'],p['pending'])==(80,80,2)
    assert len([x for x in p['domains'] if x['done']])==5
    water(client,h,1000);assert state(client,h)['today_xp']==80
    food2=client.post('/api/food-logs',headers=h,json={'product_id':pid,'amount_g':50,'meal_type':'lunch'}).json();assert client.delete(f"/api/food-logs/{food.json()['id']}",headers=h).status_code==200
    assert state(client,h)['today_xp']==80  # another real source remains
    assert client.delete(f"/api/food-logs/{food2['id']}",headers=h).status_code==200
    assert state(client,h)['today_xp']==65

def test_purchase_concurrency_isolation_and_no_xp_spend(client,v2):
    h,uid=person(client,400);p=activate(client,h);assert p['available']==20
    body={'code':'aurora_nick','request_id':str(uuid4())}
    def buy(b):return client.post('/api/economy/purchase',headers=h,json=b)
    with ThreadPoolExecutor(4) as pool:r=list(pool.map(buy,[body]*4))
    assert all(x.status_code==200 for x in r)
    p=state(client,h);assert (p['xp'],p['available'])==(400,0)
    assert sum(x['owned'] and x['code']=='aurora_nick' for x in p['items'])==1
    assert buy({'code':'violet_theme','request_id':body['request_id']}).status_code==409
    assert buy({'code':'violet_theme','request_id':str(uuid4())}).status_code==409
    assert client.post('/api/economy/equip',headers=h,json={'code':'aurora_nick'}).status_code==200
    other=new_user_headers();activate(client,other)
    assert client.post('/api/economy/equip',headers=other,json={'code':'aurora_nick'}).status_code==409
    assert state(client,h)['active_nick']=='aurora_nick'

def test_fixed_windows_pending_reversal_and_ledger(client,v2,monkeypatch):
    from datetime import datetime,timezone,date
    from backend.core import clock
    from backend.database import economy as e
    from backend.database.db import SessionLocal
    from backend.database.models import User
    stamp=[datetime(2026,1,1,12,tzinfo=timezone.utc)]
    monkeypatch.setattr(clock,'now',lambda:stamp[0])
    h=new_user_headers();assert activate(client,h)['available']==5
    uid=client.post('/api/auth',headers=h).json()['id']
    async def simulate():
        async with SessionLocal() as s:
            u,a=await e.activate(s,uid)
            for i in [0,1,2,3,4,5,14,15,16,17,18,19]:
                stamp[0]=datetime(2026,1,1,12,tzinfo=timezone.utc)+timedelta(days=i)
                d=e.today(a)
                for k in ('water','sleep'):await e.record(s,u,a,k,d,True)
            stamp[0]=datetime(2026,1,30,12,tzinfo=timezone.utc)
            await e.refresh(s,u,a)
            assert not await s.get(e.RewardClaim,(uid,'month:0'))
            assert (await s.get(e.RewardClaim,(uid,'cycle:0:6'))).active
            assert (await s.get(e.RewardClaim,(uid,'cycle:1:6'))).active
            stamp[0]+=timedelta(days=1);await e.refresh(s,u,a)
            m=await s.get(e.RewardClaim,(uid,'month:0'));assert m.active and m.amount==15 and m.due==date(2026,2,1)
            assert (await e.state(s,u,a))['pending']==15
            stamp[0]+=timedelta(days=1);assert (await e.state(s,u,a))['pending']==0
            before=(await e.state(s,u,a))['available']
            await e.record(s,u,a,'water',date(2026,1,1),False)
            after=await e.state(s,u,a);assert before-after['available']==25 # daily 2 + cycle threshold 8 + month 15
            await e.record(s,u,a,'water',date(2026,1,1),True)
            p=await e.state(s,u,a);assert p['pending']==25
            assert p['available']==after['available']
            # No new award for prior day that was not recorded: a backfill can't create bonus.
            await e.record(s,u,a,'movement',date(2026,1,2),True)
            assert not await s.get(e.RewardClaim,(uid,'xp:movement:2026-01-02'))
            cs=await e.claims(s,a)
            for curr in ('xp','diamonds'):
                ledger=await s.scalar(select(func.sum(e.RewardLedger.delta)).where(e.RewardLedger.user_id==uid,e.RewardLedger.currency==curr))
                assert ledger==sum(c.amount for c in cs if c.active and c.currency==curr)
            await s.commit()
    client.portal.call(simulate)

def test_feature_flag_rollback_blocks_second_wallet(client,v2,monkeypatch):
    from backend.core.config import settings
    h=new_user_headers();activate(client,h);water(client,h,1000);water(client,h,1000)
    monkeypatch.setattr(settings,'economy_v2',False)
    assert client.get('/api/economy',headers=h).status_code==404
    assert client.post('/api/shop/buy',headers=h,json={'code':'freeze'}).status_code==409
    assert water(client,h,-500)['xp_awarded']==0
    monkeypatch.setattr(settings,'economy_v2',True)
    assert activate(client,h)['xp']==0
    assert water(client,h,500)['xp_awarded']==10

def test_planned_rest_only_tomorrow_and_same_domain_cap(client,v2,monkeypatch):
    from datetime import datetime,timezone
    from backend.core import clock
    from conftest import PROFILE
    from backend.database import economy as e
    from backend.database.db import SessionLocal
    stamp=[datetime(2026,1,5,12,tzinfo=timezone.utc)] # Monday; Tuesday off
    monkeypatch.setattr(clock,'now',lambda:stamp[0])
    h=new_user_headers();assert client.put('/api/profile',headers=h,json={**PROFILE,'training_days':[0,2,4]}).status_code==200
    activate(client,h)
    uid=client.post('/api/auth',headers=h).json()['id']
    assert client.post('/api/economy/complete-rest',headers=h).status_code==422
    assert client.post('/api/economy/plan-rest',headers=h).json()['rest_planned_tomorrow']
    assert client.post('/api/economy/plan-rest',headers=h).json()['xp']==0
    stamp[0]+=timedelta(days=1)
    assert client.post('/api/economy/plan-rest',headers=h).status_code==422 # Wednesday is training day
    r=client.post('/api/economy/complete-rest',headers=h);assert r.status_code==200,r.text
    assert r.json()['today_xp']==30
    assert client.post('/api/economy/complete-rest',headers=h).json()['today_xp']==30
    assert client.post('/api/economy/undo-rest',headers=h).json()['today_xp']==0
    assert client.post('/api/economy/complete-rest',headers=h).json()['today_xp']==30
    async def workout():
        async with SessionLocal() as s:
            assert await e.movement(s,uid,stamp[0])==0
            await s.commit()
    client.portal.call(workout)
    assert state(client,h)['today_xp']==30

def test_delete_cascades_and_export_owner_only(client,v2):
    from backend.database.db import SessionLocal
    from backend.database import economy as e
    from backend.database.models import User
    from backend.api.feedback import build_export
    import io,zipfile
    h,uid=person(client,400);activate(client,h)
    assert client.post('/api/economy/purchase',headers=h,json={'code':'aurora_nick','request_id':str(uuid4())}).status_code==200
    h2,uid2=person(client,0);activate(client,h2)
    async def verify_export():
        async with SessionLocal() as s:
            z=zipfile.ZipFile(io.BytesIO(await build_export(s,await s.get(User,uid))))
            text=z.read('экономика.csv').decode('utf-8-sig')
            assert 'purchase:aurora_nick' in text
            z2=zipfile.ZipFile(io.BytesIO(await build_export(s,await s.get(User,uid2))))
            assert 'purchase:aurora_nick' not in z2.read('экономика.csv').decode('utf-8-sig')
    client.portal.call(verify_export)
    assert client.delete('/api/account',headers=h).status_code==204
    async def deleted():
        async with SessionLocal() as s:
            for model in (e.RewardAccount,e.RewardClaim,e.RewardLedger,e.RewardPurchase):
                assert not await s.scalar(select(func.count()).select_from(model).where(model.user_id==uid))
            assert await s.get(e.RewardAccount,uid2)
    client.portal.call(deleted)

def test_distinct_purchase_requests_cannot_overspend(client,v2):
    h,_=person(client,800);assert activate(client,h)['available']==40
    def buy(code):
        return client.post('/api/economy/purchase',headers=h,json={'code':code,'request_id':str(uuid4())})
    with ThreadPoolExecutor(2) as pool:
        result=list(pool.map(buy,['rose_nick','violet_theme']))
    assert sorted(r.status_code for r in result)==[200,409]
    p=state(client,h);assert p['available']==0 and p['xp']==800
    assert sum(x['owned'] for x in p['items'] if x['code'] in ('rose_nick','violet_theme'))==1

def test_pro_legacy_boost_does_not_change_preview_rewards(client,v2):
    from datetime import datetime,timezone
    from backend.database.db import SessionLocal
    from backend.database.models import User
    h,uid=person(client)
    async def boost():
        async with SessionLocal() as s:
            until=datetime.now(timezone.utc)+timedelta(days=30)
            await s.execute(update(User).where(User.id==uid).values(pro_until=until,boost_until=until));await s.commit()
    client.portal.call(boost)
    activate(client,h);other=new_user_headers();activate(client,other)
    for x in (h,other):
        water(client,x,1000);assert water(client,x,1000)['xp_awarded']==10
        assert client.post('/api/checkin',headers=x,json={'sleep':1,'quality':1,'energy':1}).status_code==200
    a,b=state(client,h),state(client,other)
    assert (a['xp'],a['today_xp'],a['available'],a['pending'])==(b['xp'],b['today_xp'],b['available'],b['pending'])==(20,20,5,2)
