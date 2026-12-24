"""Synthetic health diary integration through the real loopback auth dependency."""
from uuid import uuid4
import httpx
import pytest
from conftest import new_user_headers
from backend.core.config import settings

PREFIX = '/api/health-diary'
VERSION = 'local-test-v1'


def dev_headers(uid=-731, consent=None):
    h = {'Authorization': f'tma dev={uid}', 'X-Timezone': 'Asia/Yekaterinburg'}
    if consent:
        h['X-Health-Consent'] = consent
    return h


@pytest.fixture
def dev_request(client, monkeypatch):
    monkeypatch.setattr(settings, 'dev_auth', True)
    monkeypatch.setattr(settings, 'bot_token', '')
    monkeypatch.setattr(settings, 'webapp_url', 'http://localhost:8000')
    from backend.api.main import app

    def send(method, path, *, headers=None, peer='127.0.0.1', host='http://localhost:8000', **kwargs):
        async def run():
            transport = httpx.ASGITransport(app=app, client=(peer, 4567))
            async with httpx.AsyncClient(transport=transport, base_url=host) as c:
                return await c.request(method, path, headers=headers or dev_headers(), **kwargs)
        return client.portal.call(run)

    for uid in (-731, -732):
        assert send('DELETE', '/api/account', headers=dev_headers(uid)).status_code == 204
    return send


def grant(send, uid=-731):
    initial = send('GET', PREFIX, headers=dev_headers(uid)).json()
    h = dev_headers(uid, initial['consent_id'])
    response = send('POST', PREFIX + '/consent', headers=h, json={'accepted': True, 'version': VERSION})
    assert response.status_code == 200, response.text
    state = response.json()
    assert state['consent'] and state['consent_version'] == VERSION and state['consent_at']
    return dev_headers(uid, state['consent_id']), state


def lab(**kwargs):
    return {'id': str(uuid4()), 'marker': 'Показатель A (вымышленный)', 'day': '2020-03-01', 'value': 2.5, 'unit': 'ед.', 'reference': 'Учебный бланк'} | kwargs


def plan(**kwargs):
    return {'id': str(uuid4()), 'name': 'Добавка A (вымышленная)', 'dose': '1 условная порция', 'slots': ['morning', 'evening'], 'times': {'morning': '08:00'}} | kwargs


def test_production_and_unsigned_are_disabled(client):
    for h, expected in [(new_user_headers(), 404), ({}, 401)]:
        r = client.get(PREFIX, headers=h)
        assert r.status_code == expected
        assert 'no-store' in r.headers['Cache-Control']


def test_dev_requires_loopback_no_proxy_and_no_real_token(dev_request, monkeypatch):
    for opts in ({'peer': '203.0.113.1'}, {'host': 'https://tunnel.test'}, {'headers': dev_headers() | {'X-Forwarded-For': '127.0.0.1'}}):
        assert dev_request('GET', PREFIX, **opts).status_code in (401, 404)
    monkeypatch.setattr(settings, 'bot_token', 'TEST-NONEMPTY')
    assert dev_request('GET', PREFIX).status_code == 404


def test_explicit_versioned_consent_and_no_input_echo(dev_request):
    send = dev_request
    initial = send('GET', PREFIX).json()
    assert initial['consent'] is False and not initial['labs']
    assert send('POST', PREFIX + '/labs', json=lab()).status_code == 403
    assert send('POST', PREFIX + '/consent', json={'accepted': True, 'version': VERSION}).status_code == 409
    for body in ({'accepted': False, 'version': VERSION}, {'accepted': True, 'version': 'old'}, {'accepted': 1, 'version': VERSION}):
        assert send('POST', PREFIX + '/consent', json=body).status_code == 422
    h, state = grant(send)
    assert grant(send)[1]['consent_id'] == state['consent_id']
    for bad in (lab(marker='SECRET TEST', value='SECRET TEST'), lab(day='2999-01-01'), lab(unit=' '), lab(value=True), lab(user_id=99)):
        r = send('POST', PREFIX + '/labs', headers=h, json=bad)
        assert r.status_code == 422
        assert 'SECRET TEST' not in r.text and 'input' not in r.text
        assert 'no-store' in r.headers['Cache-Control']


def test_labs_isolation_idempotence_and_export(dev_request):
    send = dev_request
    a, _ = grant(send); b, _ = grant(send, -732)
    row = lab()
    r = send('POST', PREFIX + '/labs', headers=a, json=row)
    assert r.status_code == 200 and r.json()['labs'] == [row]
    assert send('POST', PREFIX + '/labs', headers=a, json=row).json()['labs'] == [row]
    assert send('POST', PREFIX + '/labs', headers=a, json=row | {'value': 3}).status_code == 409
    assert send('GET', PREFIX, headers=b).json()['labs'] == []
    assert send('GET', PREFIX + '/today', headers=a).json()['labs'] == []
    assert send('DELETE', PREFIX + '/labs/' + row['id'], headers=b).status_code == 404
    exported = send('GET', PREFIX + '/export', headers=a)
    assert exported.status_code == 200 and exported.json()['labs'] == [row]
    assert 'consent_id' not in exported.json()
    assert 'attachment' in exported.headers['Content-Disposition']
    assert 'no-store' in exported.headers['Cache-Control']
    assert send('GET', PREFIX, headers=a).json()['labs'] == [row]
    assert send('DELETE', PREFIX + '/labs/' + row['id'], headers=a).json()['labs'] == []


def test_supplement_marks_are_atomic_daily_unique_and_snapshot(dev_request):
    send = dev_request
    h, state = grant(send); b, _ = grant(send, -732)
    p, q = plan(), plan(name='Добавка B', slots=['morning'], times={})
    for x in (p, q):
        assert send('POST', PREFIX + '/supplements', headers=h, json=x).status_code == 200
    assert len(send('POST', PREFIX + '/supplements', headers=h, json=p).json()['supplements']) == 2
    assert send('PUT', PREFIX + '/supplements/' + p['id'], headers=b, json=p).status_code == 404
    day = state['day']; payload = {'day': day, 'slot': 'morning', 'done': True}
    assert send('POST', PREFIX + '/intakes', headers=h, json=payload | {'plan_id': p['id']}).status_code == 200
    assert len(send('POST', PREFIX + '/intakes', headers=h, json=payload).json()['intakes']) == 2
    assert len(send('POST', PREFIX + '/intakes', headers=h, json=payload).json()['intakes']) == 2
    assert send('POST', PREFIX + '/intakes', headers=b, json=payload | {'plan_id': p['id']}).status_code == 404
    assert send('POST', PREFIX + '/intakes', headers=h, json=payload | {'day': '2020-01-01'}).status_code == 422
    assert send('POST', PREFIX + '/intakes', headers=h, json=payload | {'done': False}).status_code == 422
    change = p | {'dose': 'Новая тестовая порция', 'slots': ['morning', 'night'], 'times': {}}
    out = send('PUT', PREFIX + '/supplements/' + p['id'], headers=h, json=change).json()
    assert len(out['intakes']) == 2
    assert next(i for i in out['intakes'] if i['planId'] == p['id'])['dose'] == p['dose']
    assert send('POST', PREFIX + '/intakes', headers=h, json=payload | {'slot': 'night'}).status_code == 200
    out = send('POST', PREFIX + '/intakes', headers=h, json=payload | {'done': False, 'plan_id': q['id']}).json()
    assert len(out['intakes']) == 2
    out = send('DELETE', PREFIX + '/supplements/' + p['id'], headers=h).json()
    assert len(out['intakes']) == 2 and out['supplements'] == [q]


def test_clear_revoke_stale_epoch_and_account_cascade(dev_request):
    send = dev_request
    h, _ = grant(send); row = lab()
    assert send('POST', PREFIX + '/labs', headers=h, json=row).status_code == 200
    cleared = send('DELETE', PREFIX + '/records', headers=h).json()
    assert cleared['consent'] and not cleared['labs']
    assert send('POST', PREFIX + '/labs', headers=h, json=row).status_code == 409
    h = dev_headers(consent=cleared['consent_id'])
    assert send('POST', PREFIX + '/labs', headers=h, json=row).status_code == 200
    revoked = send('DELETE', PREFIX + '/consent', headers=h).json()
    assert not revoked['consent'] and not revoked['labs']
    assert send('GET', PREFIX + '/export', headers=h).status_code == 403
    assert send('POST', PREFIX + '/labs', headers=h, json=row).status_code == 403
    assert send('POST', PREFIX + '/consent', headers=h, json={'accepted': True, 'version': VERSION}).status_code == 409
    fresh, new = grant(send)
    assert cleared['consent_id'] != new['consent_id'] and not new['labs']
    assert send('POST', PREFIX + '/labs', headers=h, json=row).status_code == 409
    assert send('DELETE', PREFIX + '/consent', headers=h).status_code == 409
    assert send('POST', PREFIX + '/labs', headers=fresh, json=row).status_code == 200
    assert send('DELETE', '/api/account', headers=fresh).status_code == 204
    assert send('GET', PREFIX, headers=dev_headers()).json()['consent'] is False
    assert not grant(send)[1]['labs']
