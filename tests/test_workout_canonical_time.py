from datetime import datetime, timedelta, timezone
from conftest import new_user_headers
from backend.core import clock


def test_completed_workout_returns_original_times_after_retry(client, seeded):
    h = new_user_headers()
    e = client.get('/api/programs').json()[0]['days'][0]['exercises'][0]['exercise_id']
    end = datetime.now(timezone.utc)-timedelta(minutes=1)
    start = end-timedelta(minutes=11)
    log = client.post('/api/workout-logs', headers=h, json={'title':'Timing QA','started_at':start.isoformat()}).json()['id']
    for n in range(1,4):
        r=client.post(f'/api/workout-logs/{log}/sets',headers=h,json={'exercise_id':e,'set_number':n,'reps':8,'weight_kg':40})
        assert r.status_code==200,r.text
    first=client.post(f'/api/workout-logs/{log}/complete', headers=h,json={'completed_at':end.isoformat()}).json()
    retry=client.post(f'/api/workout-logs/{log}/complete',headers=h,json={'completed_at':(end+timedelta(seconds=30)).isoformat()}).json()
    assert datetime.fromisoformat(first['started_at'])==start
    assert datetime.fromisoformat(first['completed_at'])==end
    assert first['started_at']==retry['started_at'] and first['completed_at']==retry['completed_at']
    assert retry['xp_awarded']==0


def test_manual_workout_returns_recorded_time_for_poster(client, seeded):
    h=new_user_headers()
    e=client.get('/api/programs').json()[0]['days'][0]['exercises'][0]['exercise_id']
    response=client.post('/api/workout-logs/past',headers=h,json={'title':'Manual QA','day':(clock.today()-timedelta(days=1)).isoformat(),'start':'12:00','minutes':45,'sets':[{'exercise_id':e,'set_number':1,'reps':8,'weight_kg':40}]})
    assert response.status_code==200,response.text
    w=response.json()
    assert datetime.fromisoformat(w['completed_at'])-datetime.fromisoformat(w['started_at'])==timedelta(minutes=45)


def test_manual_workout_retries_same_uuid_once_and_canonical_time(client, seeded):
    from uuid import uuid4
    h = new_user_headers()
    e = client.get('/api/programs').json()[0]['days'][0]['exercises'][0]['exercise_id']
    request = str(uuid4())
    body = {'client_request_id':request,'title':'Manual retry QA','day':(clock.today()-timedelta(days=1)).isoformat(),'start':'12:00','minutes':45,'sets':[{'exercise_id':e,'set_number':n,'reps':8,'weight_kg':40} for n in range(1,4)]}
    first = client.post('/api/workout-logs/past',headers=h,json=body)
    assert first.status_code==200,first.text
    replay = client.post('/api/workout-logs/past',headers=h,json=body)
    assert replay.status_code==200,replay.text
    assert replay.json()['id']==first.json()['id']
    assert replay.json()['started_at']==first.json()['started_at'] and replay.json()['completed_at']==first.json()['completed_at']
    assert replay.json()['xp_awarded']==0
    mismatch=client.post('/api/workout-logs/past',headers=h,json={**body,'minutes':50})
    assert mismatch.status_code==409
    assert len(client.get('/api/workout-logs',headers=h).json())==1
    other=new_user_headers()
    foreign=client.post('/api/workout-logs/past',headers=other,json=body)
    assert foreign.status_code==200 and foreign.json()['id']!=first.json()['id']


def test_manual_workout_duration_is_actual_elapsed_across_clock_change(client, seeded, monkeypatch):
    from zoneinfo import ZoneInfo
    h = {**new_user_headers(),'X-Timezone':'Europe/Berlin'}
    # The spring clock jumps from 02:00 to 03:00. A 90-minute activity
    # beginning 01:45 finishes 04:15 local, not 03:15.
    monkeypatch.setattr(clock,'now',lambda: datetime(2026,3,29,12,0,tzinfo=ZoneInfo('Europe/Berlin')))
    e=client.get('/api/programs').json()[0]['days'][0]['exercises'][0]['exercise_id']
    body={'title':'DST QA','day':'2026-03-29','start':'01:45','minutes':90,'sets':[{'exercise_id':e,'set_number':1,'reps':8,'weight_kg':40}]}
    response=client.post('/api/workout-logs/past',headers=h,json=body)
    assert response.status_code==200,response.text
    result=response.json();start=datetime.fromisoformat(result['started_at']).astimezone(timezone.utc);end=datetime.fromisoformat(result['completed_at']).astimezone(timezone.utc)
    assert end-start==timedelta(minutes=90)
    assert end.astimezone(ZoneInfo('Europe/Berlin')).strftime('%H:%M')=='04:15'


def test_manual_workout_rejects_nonexistent_local_clock_time(client, seeded, monkeypatch):
    from zoneinfo import ZoneInfo
    h = {**new_user_headers(),'X-Timezone':'Europe/Berlin'}
    monkeypatch.setattr(clock,'now',lambda: datetime(2026,3,29,12,0,tzinfo=ZoneInfo('Europe/Berlin')))
    e=client.get('/api/programs').json()[0]['days'][0]['exercises'][0]['exercise_id']
    response=client.post('/api/workout-logs/past',headers=h,json={'title':'DST impossible','day':'2026-03-29','start':'02:30','minutes':45,'sets':[{'exercise_id':e,'set_number':1,'reps':8,'weight_kg':40}]})
    assert response.status_code==422,response.text
