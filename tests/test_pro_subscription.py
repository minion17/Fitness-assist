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


def test_training_protects_adaptive_preview_and_save_but_keeps_manual_programs_free(client, seeded):
    from conftest import PROFILE
    headers = new_user_headers()
    assert client.put('/api/profile', headers=headers, json=PROFILE).status_code == 200
    body = {'goal':'maintain','priority':'none','equipment':['Гиря','Гири'],'cycle_weeks':4}
    assert client.post('/api/programs/generate/preview', headers=headers, json=body).status_code == 403
    assert client.post('/api/programs/generate', headers=headers).status_code == 403
    public = client.get('/api/exercises').json()
    item = {'exercise_id':public[0]['id'],'sets':2,'reps':'8','rest_seconds':60}
    manual = {'name':'Manual','days':[{'name':'День','exercises':[item]}]}
    assert client.post('/api/programs', headers=headers, json=manual).status_code == 200
    adaptive = {'name':'Adaptive','adaptive':True,'cycle_weeks':4,'days':[{'name':'A','exercises':[item]},{'name':'B','exercises':[item]}]}
    assert client.post('/api/programs', headers=headers, json=adaptive).status_code == 403
    grant_pro(client, headers)
    assert client.post('/api/programs/generate/preview', headers=headers, json=body).status_code == 200
    assert client.post('/api/programs', headers=headers, json=adaptive).status_code == 200
