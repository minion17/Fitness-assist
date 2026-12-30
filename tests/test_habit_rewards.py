from datetime import timedelta
import random

from conftest import new_user_headers, make_init_data, USER
from backend.core import clock


def test_daily_habits_award_only_for_all_and_undo(client):
    h = new_user_headers()
    xp = lambda: client.post('/api/auth', headers=h).json()['progress']['xp']
    a = client.post('/api/habits', headers=h, json={'title': 'Read'}).json()[0]['id']
    b = client.post('/api/habits', headers=h, json={'title': 'Walk'}).json()[1]['id']
    tick = lambda i, done: client.post(f'/api/habits/{i}/check?with_xp=true', headers=h, json={'done': done}).json()
    start = xp()
    assert tick(a, True)['xp_awarded'] == 0
    assert tick(b, True)['xp_awarded'] == 20
    assert xp() == start + 20
    assert tick(b, True)['xp_awarded'] == 0
    assert client.get('/api/habits?with_xp=true', headers=h).json()['reward_xp'] == 20
    assert tick(b, False)['xp_revoked'] == 20
    assert xp() == start
    assert tick(b, True)['xp_awarded'] == 20
    assert xp() == start + 20
    assert client.post('/api/bootstrap', headers=h).json()['habit_reward_xp'] == 20
    assert isinstance(client.get('/api/habits', headers=h).json(), list)


def test_lifecycle_never_grants_reward_and_revokes_incomplete(client):
    h = new_user_headers()
    a = client.post('/api/habits', headers=h, json={'title': 'Read'}).json()[0]['id']
    b = client.post('/api/habits', headers=h, json={'title': 'Walk'}).json()[1]['id']
    tick = lambda i, done: client.post(f'/api/habits/{i}/check?with_xp=true', headers=h, json={'done': done}).json()
    assert tick(a, True)['xp_awarded'] == 0
    assert client.delete(f'/api/habits/{b}?with_xp=true', headers=h).json()['reward_xp'] == 0
    assert tick(a, True)['xp_awarded'] == 0
    assert client.post(f'/api/habits/{b}/restore?with_xp=true', headers=h).json()['xp_awarded'] == 0
    assert tick(b, True)['xp_awarded'] == 20
    r = client.post('/api/habits?with_xp=true', headers=h, json={'title':'Stretch'}).json()
    assert r['xp_revoked'] == 20 and r['reward_xp'] == 0
    c = r['habits'][-1]['id']
    assert client.delete(f'/api/habits/{c}?with_xp=true', headers=h).json()['xp_awarded'] == 0
    assert tick(b, False)['xp_revoked'] == 0
    assert tick(b, True)['xp_awarded'] == 20
    assert client.delete(f'/api/habits/{a}?with_xp=true', headers=h).json()['reward_xp'] == 20
    assert client.delete(f'/api/habits/{b}?with_xp=true', headers=h).json()['xp_revoked'] == 20


def test_bot_day_and_ownership(client):
    from backend.api.habits import tick_from_bot
    from backend.database.db import SessionLocal

    tg_id = random.randint(3 * 10**9, 4 * 10**9)
    h = {'Authorization': f'tma {make_init_data({**USER, "id": tg_id})}'}
    a = client.post('/api/habits', headers=h, json={'title':'Read'}).json()[0]['id']
    r = client.post(f'/api/habits/{a}/check?with_xp=true', headers=h, json={'done':True,'day':(clock.today()-timedelta(days=1)).isoformat()}).json()
    assert r['xp_awarded'] == 0 and not r['habits'][0]['done']
    async def bot(id, done=True):
        async with SessionLocal() as s:
            return await tick_from_bot(s, id, a, done)
    assert client.portal.call(bot, tg_id+1) is None
    assert client.portal.call(bot, tg_id) is not None
    assert client.get('/api/habits?with_xp=true', headers=h).json()['reward_xp'] == 20
    assert client.portal.call(bot, tg_id, False) is not None
    assert client.get('/api/habits?with_xp=true', headers=h).json()['reward_xp'] == 0


def test_concurrent_last_ticks_are_atomic_and_rolling_cap(client, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor

    h = new_user_headers()
    start = clock.today()
    now = [start]
    monkeypatch.setattr(clock, 'today', lambda: now[0])
    a = client.post('/api/habits', headers=h, json={'title':'Read'}).json()[0]['id']
    b = client.post('/api/habits', headers=h, json={'title':'Walk'}).json()[1]['id']
    def tick(i):
        return client.post(f'/api/habits/{i}/check?with_xp=true', headers=h, json={'done':True}).json()['xp_awarded']
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(tick, [a,b])) == [0,20]
    assert client.post('/api/auth',headers=h).json()['progress']['xp'] == 20
    now[0] += timedelta(days=1)
    assert tick(a) == tick(b) == 0  # timezone hopping can't pay a second daily reward within 20h
    assert client.get('/api/habits?with_xp=true', headers=h).json()['reward_xp'] == 0


def test_stale_offline_day_does_not_award(client):
    h = new_user_headers()
    a = client.post('/api/habits', headers=h, json={'title':'Read'}).json()[0]['id']
    r=client.post(f'/api/habits/{a}/check?with_xp=true',headers=h,json={'done':True,'day':(clock.today()-timedelta(days=5)).isoformat()}).json()
    assert r['xp_awarded']==0
    assert client.get('/api/habits?with_xp=true',headers=h).json()['reward_xp']==0
