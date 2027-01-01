"""Regression: source corrections during a preview pause must precede any spend."""
from datetime import datetime, timedelta, timezone
import pytest
from sqlalchemy import select, func
from test_shop import person
from test_economy_v2 import activate, state, water

@pytest.mark.parametrize('buy_before_pause',[False,True])
def test_pause_resume_purchase_reconciles_source_before_spend(client,monkeypatch,buy_before_pause):
    from backend.core import clock
    from backend.core.config import settings
    from backend.database import economy as e
    from backend.database.db import SessionLocal
    from backend.database.models import User
    from uuid import uuid4
    stamp=[datetime(2026,1,1,12,tzinfo=timezone.utc)]
    monkeypatch.setattr(clock,'now',lambda:stamp[0])
    monkeypatch.setattr(settings,'economy_v2',True)
    h,uid=person(client,300)
    assert activate(client,h)['available']==15
    for _ in range(3):
        water(client,h,1000);water(client,h,1000)
        assert client.post('/api/checkin',headers=h,json={'sleep':1,'quality':1,'energy':1}).status_code==200
        stamp[0]+=timedelta(days=1)
    stamp[0]+=timedelta(days=1)
    assert state(client,h)['available']==29 # 15 migration + 3*2 daily + 8 cycle
    purchase={'code':'aurora_nick','request_id':str(uuid4()),'price_version':'v1'}
    if buy_before_pause:
        result=client.post('/api/economy/purchase',headers=h,json=purchase)
        assert result.status_code==200 and result.json()['available']==9
    monkeypatch.setattr(settings,'economy_v2',False)
    undo={'delta_ml':-1000,'day':'2026-01-01','client_request_id':str(uuid4())}
    assert client.post('/api/water',headers=h,json=undo).status_code==200
    assert client.get('/api/economy',headers=h).status_code==404
    assert client.post('/api/shop/buy',headers=h,json={'code':'freeze'}).status_code==409
    monkeypatch.setattr(settings,'economy_v2',True)
    # No call to /activate between resuming and the actual spend/retry.
    result=client.post('/api/economy/purchase',headers=h,json=purchase)
    assert result.status_code==(200 if buy_before_pause else 409),result.text
    p=state(client,h)
    assert (p['available'],p['pending'],p['debt'])==((0,0,1) if buy_before_pause else (19,0,0))
    assert next(item for item in p['items'] if item['code']=='aurora_nick')['owned']==buy_before_pause
    restore={**undo,'delta_ml':1000,'client_request_id':str(uuid4())}
    assert client.post('/api/water',headers=h,json=restore).status_code==200
    p=state(client,h)
    assert (p['available'],p['pending'],p['debt'])==((0,10,1) if buy_before_pause else (19,10,0))
    stamp[0]+=timedelta(days=2)
    p=state(client,h)
    assert (p['available'],p['pending'],p['debt'])==((9,0,0) if buy_before_pause else (29,0,0))
    async def ledger():
        async with SessionLocal() as s:
            net=await s.scalar(select(func.sum(e.RewardLedger.delta)).where(e.RewardLedger.user_id==uid,e.RewardLedger.currency=='diamonds'))
            xp=await s.scalar(select(User.xp).where(User.id==uid))
            xp_net=await s.scalar(select(func.sum(e.RewardLedger.delta)).where(e.RewardLedger.user_id==uid,e.RewardLedger.currency=='xp'))
            assert net==p['available']+p['pending']-p['debt']
            assert xp==300+xp_net==p['xp']
    client.portal.call(ledger)


@pytest.mark.parametrize('source',['food','habit'])
def test_pause_resume_reconciles_diary_and_habit_undo_before_spend(client,monkeypatch,source,seeded):
    from backend.core import clock
    from backend.core.config import settings
    from backend.database.db import SessionLocal
    from backend.database.models import Product
    from uuid import uuid4
    stamp=[datetime.now(timezone.utc)]
    source_day=stamp[0].date().isoformat()
    monkeypatch.setattr(clock,'now',lambda:stamp[0])
    monkeypatch.setattr(settings,'economy_v2',True)
    h,_=person(client,380)
    assert activate(client,h)['available']==19
    assert client.post('/api/checkin',headers=h,json={'sleep':1,'quality':1,'energy':1}).status_code==200
    if source=='food':
        async def product():
            async with SessionLocal() as s:return await s.scalar(select(Product.id).where(Product.owner_user_id.is_(None)).limit(1))
        pid=client.portal.call(product)
        r=client.post('/api/food-logs',headers=h,json={'product_id':pid,'amount_g':100,'meal_type':'breakfast'})
        assert r.status_code==200,r.text
        rid=r.json()['id']
        assert client.post('/api/economy/complete-diary',headers=h).status_code==200
    else:
        rid=client.post('/api/habits',headers=h,json={'title':'Reading'}).json()[0]['id']
        assert client.post(f'/api/habits/{rid}/check',headers=h,json={'done':True}).status_code==200
    assert state(client,h)['pending']==2
    stamp[0]+=timedelta(days=1)
    monkeypatch.setattr(settings,'economy_v2',False)
    if source=='food':assert client.delete(f'/api/food-logs/{rid}',headers=h).status_code==200
    else:assert client.post(f'/api/habits/{rid}/check',headers=h,json={'done':False,'day':source_day}).status_code==200
    stamp[0]+=timedelta(days=1)
    monkeypatch.setattr(settings,'economy_v2',True)
    result=client.post('/api/economy/purchase',headers=h,json={'code':'aurora_nick','request_id':str(uuid4())})
    assert result.status_code==409,result.text
    p=state(client,h)
    assert (p['available'],p['pending'],p['debt'],p['xp'])==(19,0,0,390)
