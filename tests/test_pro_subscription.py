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


def test_configured_team_member_has_pro_without_payment(client, seeded, monkeypatch):
    from backend.core.config import settings
    from conftest import PROFILE, USER, make_init_data
    admin = 876543210
    monkeypatch.setattr(settings, 'admin_ids', f'{admin}, invalid, 876543211')
    headers = {'Authorization': f'tma {make_init_data({**USER, "id": admin})}'}
    other = new_user_headers()
    assert client.get('/api/subscription', headers=headers).json()['active'] is True
    assert client.get('/api/subscription', headers=other).json()['active'] is False
    assert client.put('/api/profile', headers=headers, json=PROFILE).status_code == 200
    assert client.post('/api/programs/generate/preview', headers=headers,
        json={'goal':'maintain','priority':'none','equipment':['Гиря','Гири'],'cycle_weeks':4}).status_code == 200
    client.post('/api/consent', headers=headers, json={'health': False})
    body = {'input': {'allergies': ''}, 'plan': {'days': [], 'shopping': [], 'warnings': []}}
    assert client.put('/api/meal-plan', headers=headers, json=body).status_code == 200
    monkeypatch.setattr(settings, 'admin_ids', '')
    assert client.get('/api/subscription', headers=headers).json()['active'] is False


def test_local_dev_pro_is_never_available_when_dev_auth_off(monkeypatch):
    from backend.api.subscription import has_pro
    from backend.core.config import settings
    from backend.database.models import User
    monkeypatch.setattr(settings, 'admin_ids', '')
    monkeypatch.setattr(settings, 'dev_auth', True)
    assert has_pro(User(telegram_id=-989))
    assert not has_pro(User(telegram_id=123))
    assert not has_pro(User(telegram_id=-1001))
    monkeypatch.setattr(settings, 'dev_auth', False)
    assert not has_pro(User(telegram_id=-989))
