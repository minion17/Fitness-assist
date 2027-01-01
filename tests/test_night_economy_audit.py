"""Regression cases for the owner-scoped, disposable PostgreSQL economy audit."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Event

import pytest
from sqlalchemy import select, func
from conftest import new_user_headers
from test_shop import person
from test_economy_v2 import activate, state, water, v2


def test_wallet_get_is_one_snapshot_during_concurrent_write(client,v2,monkeypatch):
    from backend.database import economy as e
    h=new_user_headers()
    assert activate(client,h)['xp']==0
    water(client,h,1000)
    started=Event(); release=Event()
    original=e.state
    async def delayed_state(s,u,a):
        if not started.is_set():
            started.set()
            assert await asyncio.to_thread(release.wait,5)
        return await original(s,u,a)
    monkeypatch.setattr(e,'state',delayed_state)
    with ThreadPoolExecutor(2) as pool:
        read=pool.submit(client.get,'/api/economy',headers=h)
        assert started.wait(5)
        write=pool.submit(water,client,h,1000)
        # Baseline writer can commit while the reader holds an old User object.
        # With owner serialization, it waits until the read transaction finishes.
        try:
            try:write.result(timeout=.8)
            except TimeoutError:pass
        finally:release.set()
        observed=read.result(timeout=5)
        assert observed.status_code==200, observed.text
        snapshot=observed.json()
        assert write.result(timeout=5)['ml']==2000
    assert (snapshot['xp'],snapshot['today_xp']) in {(0,0),(10,10)}
    assert state(client,h)['xp']==10


def test_legacy_record_cap_serialized_under_concurrent_distinct_events(client,monkeypatch):
    from backend.core.config import settings
    from backend.database.db import SessionLocal
    from backend.database.models import User, XpEvent
    from backend.database.rewards import award_xp
    monkeypatch.setattr(settings,'economy_v2',False)
    _,uid=person(client,0)
    async def test():
        async def submit(i):
            async with SessionLocal() as s:
                return await award_xp(s,uid,'personal_record',f'cap-race:{i}')
        # NO KEY UPDATE keeps foreign-key checks possible but prevents a writer
        # from changing User.xp until all parallel requests reach the cap check.
        async with SessionLocal() as blocker:
            await blocker.execute(select(User.id).where(User.id==uid).with_for_update(key_share=True))
            tasks=[asyncio.create_task(submit(i)) for i in range(8)]
            await asyncio.sleep(.35)
            await blocker.commit()
        awards=await asyncio.wait_for(asyncio.gather(*tasks),10)
        async with SessionLocal() as s:
            count=await s.scalar(select(func.count()).select_from(XpEvent).where(XpEvent.user_id==uid,XpEvent.event_type=='personal_record'))
            xp=await s.scalar(select(User.xp).where(User.id==uid))
        assert (count,sum(awards),xp)==(2,30,30)
    client.portal.call(test)


def test_preview_water_evolution_advances_without_legacy_currency(client,v2,monkeypatch):
    from backend.core import clock
    stamp=[datetime(2026,1,1,12,tzinfo=timezone.utc)]
    monkeypatch.setattr(clock,'now',lambda:stamp[0])
    h=new_user_headers()
    assert activate(client,h)['xp']==0
    for _ in range(7):
        water(client,h,1000);water(client,h,1000)
        stamp[0]+=timedelta(days=1)
    response=client.get('/api/achievements',headers=h)
    assert response.status_code==200,response.text
    badge=next(b for b in response.json()['items'] if b['code']=='like_water')
    assert badge['progress']==7
    assert badge['stage']==1 and badge['unlocked_at'] and badge['stage_xp']==0
    assert state(client,h)['xp']==70 # badges are cosmetic under preview


def test_device_timezone_changes_cannot_duplicate_owner_daily_xp(client,v2,monkeypatch):
    from backend.core import clock
    stamp=datetime(2026,1,1,23,tzinfo=timezone.utc)
    monkeypatch.setattr(clock,'now',lambda:stamp.astimezone(clock.tz()))
    h=new_user_headers()
    fixed={**h,'X-Timezone':'UTC'}
    assert activate(client,fixed)['timezone']=='UTC'
    water(client,fixed,1000);water(client,fixed,1000)
    for zone in ('Pacific/Kiritimati','America/Adak','UTC'):
        headers={**h,'X-Timezone':zone}
        water(client,headers,1000);water(client,headers,1000)
        assert client.post('/api/checkin',headers=headers,json={'sleep':1,'quality':1,'energy':1}).status_code==200
    p=state(client,fixed)
    assert p['timezone']=='UTC'
    assert p['xp']==20 and p['today_xp']==20 and p['pending']==2


def test_preview_duels_do_not_promise_legacy_award_or_start_new_duels(client,monkeypatch):
    from backend.api import social
    from backend.core.config import settings
    from backend.database.db import SessionLocal
    from backend.database.models import User, Duel, Friendship, Outbox
    from sqlalchemy import update
    monkeypatch.setattr(settings,'economy_v2',False)
    (ha,a),(hb,b),(hc,c),(hd,d)=[person(client,0,profile=True) for _ in range(4)]
    now=datetime.now(timezone.utc)
    async def setup():
        async with SessionLocal() as s:
            old=now-timedelta(days=40)
            await s.execute(update(User).where(User.id.in_((a,b,c,d))).values(created_at=old))
            for x,y in ((a,b),(b,a),(a,c),(c,a),(a,d),(d,a),(c,d),(d,c)):
                s.add(Friendship(user_id=x,friend_id=y,created_at=old))
            prior=Duel(challenger_id=a,opponent_id=b,metric='xp',days=3,status='done',rewarded=True,winner_id=a,starts_at=old-timedelta(days=3),ends_at=old)
            s.add(prior);await s.flush();pid=prior.id;await s.commit();return pid
    prior=client.portal.call(setup)
    active=client.post('/api/duels',headers=ha,json={'friend_id':b,'metric':'xp','days':3})
    assert active.status_code==200,active.text
    active_id=active.json()['id']
    assert client.post(f'/api/duels/{active_id}/accept',headers=hb).status_code==200
    pending=client.post('/api/duels',headers=ha,json={'friend_id':c,'metric':'xp','days':3})
    assert pending.status_code==200,pending.text
    pending_id=pending.json()['id']
    # Transition: preserve already completed legacy result; no new legacy
    # duel enters incompatible preview economics, and no fabricated +40 alert.
    monkeypatch.setattr(settings,'economy_v2',True)
    activate(client,ha)
    async def score(s,uid,*_):return 100 if uid==a else 50
    async def real_days(*_):return 6
    monkeypatch.setattr(social,'score',score);monkeypatch.setattr(social,'real_days',real_days)
    async def finish():
        async with SessionLocal() as s:
            await s.execute(update(Duel).where(Duel.id==active_id).values(ends_at=now-timedelta(seconds=1)))
            await s.commit()
            await social.finish_duels(s)
            active=await s.get(Duel,active_id);previous=await s.get(Duel,prior)
            messages=list(await s.scalars(select(Outbox.text).where(Outbox.user_id==a)))
            return (active.status,active.rewarded,previous.rewarded,messages,(await s.get(User,a)).boost_until)
    status,rewarded,old_rewarded,messages,boost=client.portal.call(finish)
    assert status=='done' and not rewarded and old_rewarded and boost is None
    assert not any('+40 XP' in x for x in messages)
    assert any('без награды' in x.casefold() for x in messages)
    assert state(client,ha)['xp']==0
    assert client.post(f'/api/duels/{pending_id}/accept',headers=hc).status_code==409
    assert client.post('/api/duels',headers=ha,json={'friend_id':d,'metric':'xp','days':3}).status_code==409
    monkeypatch.setattr(settings,'economy_v2',False)
    # Durable migrated account cannot get a new legacy wallet by pausing the flag.
    assert client.post('/api/duels',headers=hd,json={'friend_id':a,'metric':'xp','days':3}).status_code==409
    assert client.post('/api/duels',headers=hc,json={'friend_id':d,'metric':'xp','days':3}).status_code==200

def test_preview_evolutions_use_actual_workout_evidence_and_diary_days(client,v2,seeded,monkeypatch):
    from backend.core import clock
    from backend.database import economy as e
    from backend.database.db import SessionLocal
    from backend.database.models import Exercise,WorkoutLog,WorkoutSet
    stamp=[datetime(2026,1,1,12,tzinfo=timezone.utc)]
    monkeypatch.setattr(clock,'now',lambda:stamp[0])
    h=new_user_headers();activate(client,h)
    uid=client.post('/api/auth',headers=h).json()['id']
    async def simulate():
        async with SessionLocal() as s:
            exercise=await s.scalar(select(Exercise.id).limit(1))
            u,a=await e.activate(s,uid)
            for i in range(7):
                if i<5:
                    w=WorkoutLog(user_id=uid,title='Synthetic workout',started_at=stamp[0]-timedelta(minutes=15),completed_at=stamp[0])
                    s.add(w);await s.flush()
                    for n in range(1,4):s.add(WorkoutSet(workout_log_id=w.id,exercise_id=exercise,set_number=n,reps=8))
                    await s.flush()
                if i<6:await e.record(s,u,a,'movement',e.today(a),True) # day 6: only planned recovery
                await e.record(s,u,a,'nutrition',e.today(a),True)
                stamp[0]+=timedelta(days=1)
            await s.commit()
    client.portal.call(simulate)
    p=client.get('/api/achievements',headers=h).json()
    badges={b['code']:b for b in p['items']}
    assert (badges['iron_will']['progress'],badges['iron_will']['stage'],badges['iron_will']['stage_xp'])==(5,1,0)
    assert (badges['food_habits']['progress'],badges['food_habits']['stage'],badges['food_habits']['stage_xp'])==(7,1,0)
    assert 'дневник питания' in badges['food_habits']['hint']
    assert state(client,h)['xp']==6*30+7*15


def test_legacy_evolution_keeps_actual_stage_bonus(client,monkeypatch):
    from backend.core.config import settings
    monkeypatch.setattr(settings,'economy_v2',False)
    h=new_user_headers()
    badge=next(b for b in client.get('/api/achievements',headers=h).json()['items'] if b['code']=='like_water')
    assert badge['stage_xp']==25


def test_cardio_and_mobility_create_retry_delete_do_not_mint_preview_currency(client,v2):
    from test_activity_sessions import payload,consent
    h=new_user_headers();consent(client,h)
    before=activate(client,h)
    data=payload()
    r=client.post('/api/activity-sessions',headers=h,json=data)
    assert r.status_code==200,r.text
    assert client.post('/api/activity-sessions',headers=h,json=data).json()==r.json()
    assert client.delete('/api/activity-sessions/'+data['request_id'],headers=h).status_code==204
    data=payload(activity_id='morning',session_type='mobility_recovery',distance_km=None,variant_code=None,age=None,weight_kg=None,rpe=None,duration_seconds=300)
    assert client.post('/api/activity-sessions',headers=h,json=data).status_code==200
    assert client.delete('/api/activity-sessions/'+data['request_id'],headers=h).status_code==204
    after=state(client,h)
    assert [after[k] for k in ('xp','today_xp','available','pending')]==[before[k] for k in ('xp','today_xp','available','pending')]
