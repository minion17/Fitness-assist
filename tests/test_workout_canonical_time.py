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
