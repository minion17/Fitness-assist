from datetime import datetime, timedelta, timezone
from uuid import uuid4

from conftest import new_user_headers


def payload(**updates):
    end = datetime.now(timezone.utc) - timedelta(minutes=10)
    return dict(request_id=str(uuid4()), activity_id='running_outdoor',
                started_at=(end-timedelta(minutes=30)).isoformat(), ended_at=end.isoformat(),
                duration_seconds=1800, distance_km=4, rpe=8,
                variant_code='12020', weight_kg=80, age=30) | updates


def consent(client, headers):
    assert client.post('/api/consent', headers=headers, json={'health': False}).status_code == 200


def test_cardio_session_requires_consent_and_is_idempotent(client):
    a, b = new_user_headers(), new_user_headers()
    data = payload()
    response = client.post('/api/activity-sessions', headers=a, json=data)
    assert response.status_code == 403
    consent(client, a); consent(client, b)
    saved = client.post('/api/activity-sessions', headers=a, json=data)
    assert saved.status_code == 200, saved.text
    result = saved.json()
    assert result['active_kcal'] == 260 and result['gross_kcal'] == 300
    assert result['session_type'] == 'cardio'
    assert client.post('/api/activity-sessions', headers=a, json=data).json() == result
    assert client.post('/api/activity-sessions', headers=a, json=data | {'rpe': 4}).status_code == 409
    assert client.post('/api/activity-sessions', headers=a, json=data | {'request_id': str(uuid4())}).status_code == 409
    assert client.get('/api/activity-sessions', headers=b).json()['items'] == []
    assert client.delete('/api/activity-sessions/'+data['request_id'], headers=b).status_code == 404
    assert client.delete('/api/activity-sessions/'+data['request_id'], headers=a).status_code == 204
    assert client.get('/api/activity-sessions', headers=a).json()['items'] == []
    assert client.post('/api/activity-sessions', headers=a, json=data).status_code == 409
    restored = client.post('/api/activity-sessions', headers=a, json=data | {'request_id': str(uuid4())})
    assert restored.status_code == 200 and restored.json()['active_kcal'] == 260


def test_bad_inputs_and_unknown_estimation(client):
    headers = new_user_headers(); consent(client, headers)
    data = payload()
    for change in ({'rpe':True}, {'duration_seconds':0}, {'distance_km':-5}, {'age':True},
                   {'variant_code':'01015'}, {'started_at':data['ended_at']}, {'weight_kg':1},
                   {'ended_at':(datetime.now(timezone.utc)+timedelta(days=1)).isoformat()},
                   {'foo':'bar'}):
        assert client.post('/api/activity-sessions', headers=headers, json=data | change).status_code == 422
    response = client.post('/api/activity-sessions', headers=headers, json=data | {'age':None})
    assert response.status_code == 200 and response.json()['active_kcal'] is None


def test_mobility_session_never_counts_as_strength_or_estimated_calories(client):
    headers = new_user_headers(); consent(client, headers)
    data = payload(activity_id='morning', session_type='mobility_recovery',
                   distance_km=None, variant_code=None, age=None, weight_kg=None, rpe=None,
                   duration_seconds=300)
    assert client.post('/api/activity-sessions', headers=headers, json=data | {'variant_code':'12020'}).status_code == 422
    entry = client.post('/api/activity-sessions', headers=headers, json=data)
    assert entry.status_code == 200
    assert entry.json()['active_kcal'] is None and entry.json()['session_type'] == 'mobility_recovery'
    rows = client.get('/api/activity-sessions', headers=headers).json()['items']
    assert len(rows) == 1
    assert client.get('/api/activity-sessions/recent-hard-leg-load', headers=headers).json()['events'] == []


def test_recent_load_and_account_removal(client):
    from backend.database.db import SessionLocal
    from backend.database.models import User, ActivitySession, WorkoutLog, XpEvent
    from sqlalchemy import select, func
    headers = new_user_headers(); other = new_user_headers()
    consent(client, headers); consent(client, other)
    owner = client.post('/api/auth', headers=headers).json()['id']
    data = payload()
    response = client.post('/api/activity-sessions', headers=headers, json=data)
    assert response.status_code == 200
    evidence = client.get('/api/activity-sessions/recent-hard-leg-load', headers=headers).json()
    assert evidence['duration_seconds'] == 1800 and evidence['events'][0]['rpe'] == 8
    assert client.get('/api/activity-sessions/recent-hard-leg-load', headers=other).json()['duration_seconds'] == 0
    async def counts():
        async with SessionLocal() as s:
            return tuple([await s.scalar(select(func.count()).select_from(model).where(model.user_id == owner))
                          for model in (ActivitySession, WorkoutLog, XpEvent)])
    assert client.portal.call(counts) == (1, 0, 0)
    assert client.delete('/api/account', headers=headers).status_code == 204
    assert client.portal.call(counts) == (0, 0, 0)
    assert client.get('/api/activity-sessions', headers=headers).status_code == 403


def test_concurrent_overlapping_entries_are_serialized(client):
    from concurrent.futures import ThreadPoolExecutor
    headers = new_user_headers(); consent(client, headers)
    data = payload()
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda p: client.post('/api/activity-sessions', headers=headers, json=p),
                                [data, data | {'request_id':str(uuid4())}]))
    assert sorted(r.status_code for r in results) == [200, 409]
    assert len(client.get('/api/activity-sessions',headers=headers).json()['items']) == 1


def test_activity_export_contains_only_live_owned_records(client):
    import csv
    import io
    import zipfile
    from backend.api.feedback import build_export
    from backend.database.db import SessionLocal
    from backend.database.models import User

    headers, other = new_user_headers(), new_user_headers()
    consent(client, headers); consent(client, other)
    owner = client.post('/api/auth', headers=headers).json()['id']
    data = payload()
    assert client.post('/api/activity-sessions', headers=headers, json=data).status_code == 200
    assert client.post('/api/activity-sessions', headers=other, json=data | {'rpe': 4}).status_code == 200
    old_end = datetime.now(timezone.utc) - timedelta(days=2)
    old = payload(started_at=(old_end-timedelta(minutes=30)).isoformat(), ended_at=old_end.isoformat(), activity_id='morning',
                  session_type='mobility_recovery', distance_km=None, variant_code=None, age=None, weight_kg=None, rpe=None, duration_seconds=300)
    assert client.post('/api/activity-sessions', headers=headers, json=old).status_code == 200
    deleted = payload(started_at=(old_end-timedelta(days=1,minutes=30)).isoformat(),
                      ended_at=(old_end-timedelta(days=1)).isoformat())
    assert client.post('/api/activity-sessions', headers=headers, json=deleted).status_code == 200
    assert client.delete('/api/activity-sessions/'+deleted['request_id'],headers=headers).status_code == 204

    async def exported():
        async with SessionLocal() as s:
            raw = await build_export(s, await s.get(User, owner))
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                return list(csv.DictReader(io.StringIO(z.read('активность.csv').decode('utf-8-sig')), delimiter=';'))

    rows = client.portal.call(exported)
    assert [(r['Упражнение'],r['Секунды'],r['Усилие RPE'],r['Активные ккал']) for r in rows] == [
        ('morning','300','',''),('running_outdoor','1800','8','260')]
    assert rows[-1]['Расстояние, км']=='4.0'
    assert rows[-1]['Вес для расчёта, кг']=='80.0'
    assert rows[-1]['Возраст для расчёта']=='30'


def test_activity_request_status_is_owner_only_and_returns_exact_committed_row(client, seeded):
    from conftest import new_user_headers
    from datetime import datetime, timedelta, timezone
    from uuid import uuid4
    h = new_user_headers(); other = new_user_headers()
    # Use the same legal setup as the actual activity history UI.
    consent(client,h);consent(client,other)
    request=str(uuid4());end=datetime.now(timezone.utc)-timedelta(minutes=1)
    body={'request_id':request,'activity_id':'walking_outdoor','session_type':'cardio','started_at':(end-timedelta(minutes=10)).isoformat(),'ended_at':end.isoformat(),'duration_seconds':600,'rpe':3}
    stored=client.post('/api/activity-sessions',headers=h,json=body)
    assert stored.status_code==200,stored.text
    state=client.get('/api/activity-sessions/'+request,headers=h)
    assert state.status_code==200,state.text
    assert state.json()==stored.json()
    assert client.get('/api/activity-sessions/'+request,headers=other).status_code==404
    client.delete('/api/activity-sessions/'+request,headers=h)
    assert client.get('/api/activity-sessions/'+request,headers=h).status_code==404
