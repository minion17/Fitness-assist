"""Lost replies and cancellation must not duplicate or resurrect a diary entry."""
from uuid import uuid4
from conftest import new_user_headers


def setup(client):
    h = new_user_headers()
    p = client.post('/api/products', headers=h, json={'name':'Проверка доставки еды','kcal':100,'protein_g':10,'fat_g':4,'carbs_g':6}).json()
    return h, dict(product_id=p['id'], amount_g=150, meal_type='lunch', request_id=str(uuid4()))


def test_retry_keeps_one_entry_but_new_intent_is_separate(client):
    h, body = setup(client)
    a = client.post('/api/food-logs', headers=h, json=body)
    b = client.post('/api/food-logs', headers=h, json=body)
    assert a.status_code == b.status_code == 200
    assert a.json()['id'] == b.json()['id']
    assert len(client.get('/api/food-logs', headers=h).json()['items']) == 1
    c = client.post('/api/food-logs', headers=h, json={**body, 'request_id':str(uuid4())})
    assert c.json()['id'] != a.json()['id']


def test_reused_key_cannot_change_food_or_amount(client):
    h, body = setup(client)
    assert client.post('/api/food-logs', headers=h, json=body).status_code == 200
    assert client.post('/api/food-logs', headers=h, json={**body,'amount_g':200}).status_code == 409


def test_cancel_before_delivery_prevents_late_creation(client):
    h, body = setup(client)
    url = '/api/food-logs/requests/' + body['request_id']
    assert client.delete(url, headers=h).status_code == 200
    assert client.post('/api/food-logs', headers=h, json=body).status_code == 410
    assert client.get('/api/food-logs', headers=h).json()['items'] == []


def test_cancel_after_lost_reply_removes_the_saved_entry(client):
    h, body = setup(client)
    assert client.post('/api/food-logs', headers=h, json=body).status_code == 200
    url = '/api/food-logs/requests/' + body['request_id']
    assert client.delete(url, headers=h).status_code == 200
    assert client.delete(url, headers=h).status_code == 200
    assert client.get('/api/food-logs', headers=h).json()['items'] == []
    assert client.post('/api/food-logs', headers=h, json=body).status_code == 410


def test_deleted_record_is_not_recreated_by_delayed_retry(client):
    h, body = setup(client)
    a = client.post('/api/food-logs', headers=h, json=body).json()
    assert client.delete('/api/food-logs/'+str(a['id']), headers=h).status_code == 200
    assert client.post('/api/food-logs', headers=h, json=body).status_code == 410


def test_parallel_requests_have_one_effect(client):
    from concurrent.futures import ThreadPoolExecutor
    h, body = setup(client)
    with ThreadPoolExecutor(max_workers=2) as pool:
        replies = list(pool.map(lambda _:client.post('/api/food-logs',headers=h,json=body),range(2)))
    assert [r.status_code for r in replies] == [200,200]
    assert len({r.json()['id'] for r in replies}) == 1
