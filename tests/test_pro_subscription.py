from datetime import datetime, timedelta, timezone
from conftest import new_user_headers


from conftest import grant_pro, set_pro_until

def test_subscription_is_server_owned_and_protects_new_meal_plans(client):
    first, second = new_user_headers(), new_user_headers()
    assert client.get('/api/subscription').status_code == 401
    assert client.get('/api/subscription', headers=first).json()['active'] is False
    client.post('/api/consent', headers=first, json={'health': False})
    body = {'input': {'allergies': ''}, 'plan': {'days': [], 'shopping': [], 'warnings': []}}
    assert client.put('/api/meal-plan', headers=first, json=body).status_code == 403
    grant_pro(client, first)
    assert client.get('/api/subscription', headers=first).json()['active'] is True
    assert client.get('/api/subscription', headers=second).json()['active'] is False
    assert client.put('/api/meal-plan', headers=first, json=body).status_code == 200
    set_pro_until(client, first, datetime.now(timezone.utc) - timedelta(seconds=1))
    assert client.get('/api/subscription', headers=first).json()['active'] is False
    assert client.get('/api/meal-plan', headers=first).json()['plan'] == body['plan']
    assert client.put('/api/meal-plan', headers=first, json=body).status_code == 403
