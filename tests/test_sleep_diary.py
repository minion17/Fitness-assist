from datetime import datetime, timezone, timedelta
import pytest
from pydantic import ValidationError
from backend.api.sleep_diary import DiaryIn, estimated_minutes, sleep_band
from conftest import new_user_headers


def test_detail_calculation_and_validation():
    a = datetime(2026, 12, 23, 23, tzinfo=timezone.utc)
    w = a + timedelta(hours=8)
    assert estimated_minutes(a, w, 20, 15) == 445
    assert estimated_minutes(a, w, None, 15) is None
    assert sleep_band(419) == 2 and sleep_band(420) == 3
    assert DiaryIn(attempt_at=a, wake_at=w, wake_count=0).awake_min == 0
    for fields in [{'awake_min': 5, 'wake_count': 0}, {'latency_min': 500}, {'wake_at': a}]:
        with pytest.raises(ValidationError):
            DiaryIn(**({'attempt_at': a, 'wake_at': w} | fields))


def test_history_user_isolation_and_detail_disabled_for_regular_user(client):
    h, other = new_user_headers(), new_user_headers()
    assert client.post('/api/checkin', headers=h, json={'sleep':3,'quality':2}).status_code == 200
    a = client.get('/api/sleep/history?days=7', headers=h).json()
    b = client.get('/api/sleep/history?days=7', headers=other).json()
    assert len(a['days']) == 7 and a['days'][-1]['sleep'] == 3 and a['days'][-1]['quality'] == 2
    assert all(x['sleep'] is None for x in b['days'])
    assert not a['detailed_enabled']
    now = datetime.now(timezone.utc)
    assert client.post('/api/sleep/diary', headers=h, json={'attempt_at':(now-timedelta(hours=8)).isoformat(),'wake_at':now.isoformat()}).status_code == 404


def test_quick_completion_timestamp_is_set_once(client):
    h = new_user_headers()
    r = client.post('/api/checkin', headers=h, json={'sleep':3}).json()
    assert r['complete'] is False and r['completed_at'] is None
    r = client.post('/api/checkin', headers=h, json={'quality':2,'energy':3}).json()
    assert r['complete'] is True and r['completed_at']
    stamp = r['completed_at']
    r2 = client.post('/api/checkin', headers=h, json={'quality':3}).json()
    assert r2['quality'] == 3 and r2['completed_at'] == stamp
    assert client.get('/api/checkin', headers=h).json()['completed_at'] == stamp
