from conftest import grant_pro, new_user_headers, versioned_meal_fixture, seed_legacy_meal_plan


def saved(client, headers):
    r = client.get('/api/meal-plan', headers=headers).json()
    return r and {k: r[k] for k in ('input', 'plan')}


def test_saved_plan_is_private_and_requires_consent(client):
    first, second = new_user_headers(), new_user_headers()
    body = versioned_meal_fixture()
    grant_pro(client, first)
    assert client.get('/api/meal-plan', headers=first).json() is None
    assert client.put('/api/meal-plan', headers=first, json=body).status_code == 403
    client.post('/api/consent', headers=first, json={'health': False})
    assert client.put('/api/meal-plan', headers=first, json=body).json() == body
    assert saved(client, first) == body
    assert client.get('/api/meal-plan', headers=second).json() is None
    with_allergy = versioned_meal_fixture(0)
    assert client.put('/api/meal-plan', headers=first, json=with_allergy).status_code == 403
    assert saved(client, first) == body
    client.post('/api/consent', headers=first, json={'health': True})
    assert client.put('/api/meal-plan', headers=first, json=with_allergy).status_code == 200
    client.post('/api/consent', headers=first, json={'health': False})
    assert client.get('/api/meal-plan', headers=first).json() is None


def test_saved_plan_rejects_invalid_and_oversized_payload_atomically(client):
    headers = new_user_headers()
    grant_pro(client, headers)
    client.post('/api/consent', headers=headers, json={'health': True})
    body = versioned_meal_fixture()
    assert client.put('/api/meal-plan', headers=headers, json=body).status_code == 200
    assert client.put('/api/meal-plan', headers=headers, json={'input': [], 'plan': {}}).status_code == 422
    assert client.put('/api/meal-plan', headers=headers, json={**body, 'plan': {**body['plan'], 'days': 'invalid'}}).status_code == 422
    assert client.put('/api/meal-plan', headers=headers, json={**body, 'plan': {**body['plan'], 'warnings': ['x' * 300000]}}).status_code == 422
    assert saved(client, headers) == body


def test_saved_plan_rejects_negative_non_finite_and_incomplete_meals_before_replacing_existing(client):
    from copy import deepcopy
    import json

    headers = new_user_headers()
    grant_pro(client, headers)
    client.post('/api/consent', headers=headers, json={'health': False})
    meal = {'id': 'valid', 'name': 'Проверка', 'meal': 'lunch', 'ingredients': [{'grams': 200}],
            'nutrition': {'kcal': 320, 'protein_g': 18, 'fat_g': 10, 'carbs_g': 39}}
    body = {'input': {'allergies': ''}, 'plan': {'days': [{'day': 1, 'meals': [meal],
        'totals': dict(meal['nutrition'])}], 'shopping': [{'product': 'Пример', 'grams': 200}],
        'warnings': []}}
    seed_legacy_meal_plan(client, headers, body)
    assert client.get('/api/meal-plan', headers=headers).json()['plan'] == body['plan']
    invalids = []
    for field in meal['nutrition']:
        for value in [-1, None, float('nan'), float('inf'), '20', True, 9000]:
            broken = deepcopy(body)
            broken['plan']['days'][0]['meals'][0]['nutrition'][field] = value
            invalids.append(broken)
    for value in [-1, 0, float('nan'), float('inf')]:
        broken = deepcopy(body)
        broken['plan']['days'][0]['meals'][0]['ingredients'][0]['grams'] = value
        invalids.append(broken)
    for key in ('totals', 'shopping'):
        broken = deepcopy(body)
        if key == 'totals':
            broken['plan']['days'][0]['totals']['protein_g'] = -4
        else:
            broken['plan']['shopping'][0]['grams'] = -200
        invalids.append(broken)
    broken = deepcopy(body)
    broken['plan']['days'][0]['meals'] = []
    invalids.append(broken)
    for bad in invalids:
        response = client.put('/api/meal-plan', headers=headers, content=json.dumps(bad))
        assert response.status_code == 422, (bad, response.status_code)
        assert saved(client, headers) == body
    assert client.put('/api/meal-plan/today/0', headers=headers, json={'completed': True}).status_code == 200


def test_new_questionnaire_allergy_blocks_repeating_old_menu_without_changing_it(client):
    from conftest import PROFILE
    h = new_user_headers()
    grant_pro(client,h)
    assert client.post('/api/consent',headers=h,json={'health':True}).status_code==200
    body=versioned_meal_fixture()
    assert client.put('/api/meal-plan',headers=h,json=body).status_code==200
    assert client.put('/api/profile',headers=h,json={**PROFILE,'allergies':['nuts']}).status_code==200
    response=client.put('/api/meal-plan',headers=h,json=body)
    assert response.status_code==422,response.text
    assert saved(client,h)==body


def test_changed_diet_blocks_exact_repeat_without_rewriting_existing_menu(client):
    h = new_user_headers()
    grant_pro(client,h)
    assert client.post('/api/consent',headers=h,json={'health':True}).status_code==200
    body=versioned_meal_fixture()
    assert client.put('/api/meal-plan',headers=h,json=body).status_code==200
    assert client.put('/api/meal-preferences',headers=h,json={'days':7,'goal':'maintenance','dietary_type':'vegan','allergies':'арахис'}).status_code==200
    result=client.put('/api/meal-plan',headers=h,json=body)
    assert result.status_code==422,result.text
    assert saved(client,h)==body


def test_new_allergy_suspends_active_menu_but_keeps_diary_and_saved_snapshot(client):
    from conftest import PROFILE
    h = new_user_headers()
    grant_pro(client,h)
    assert client.post('/api/consent',headers=h,json={'health':True}).status_code==200
    body=versioned_meal_fixture(1)
    assert client.put('/api/meal-plan',headers=h,json=body).status_code==200
    before=client.get('/api/meal-plan/today',headers=h).json()
    assert before['meals']
    assert client.put('/api/meal-plan/today/0',headers=h,json={'completed':True}).status_code==200
    diary=client.get('/api/food-logs',headers=h).json()
    assert diary['items']
    assert client.put('/api/profile',headers=h,json={**PROFILE,'allergies':['nuts']}).status_code==200
    active=client.get('/api/meal-plan/today',headers=h).json()
    assert active['restrictions_changed'] is True and active['meals']==[]
    assert client.get('/api/meal-plan',headers=h).json()['restrictions_changed'] is True
    assert saved(client,h)==body  # no hidden rewrite or deletion
    assert client.put('/api/meal-plan/today/1',headers=h,json={'completed':True}).status_code==409
    assert client.get('/api/food-logs',headers=h).json()['items']==diary['items']
    # The user must retain the ability to undo a prior real diary entry.
    assert client.put('/api/meal-plan/today/0',headers=h,json={'completed':False}).status_code==200
    assert not client.get('/api/food-logs',headers=h).json()['items']


def test_changed_preference_suspends_stale_menu_and_rebuilt_menu_is_available(client):
    h=new_user_headers()
    grant_pro(client,h)
    assert client.post('/api/consent',headers=h,json={'health':True}).status_code==200
    assert client.put('/api/meal-plan',headers=h,json=versioned_meal_fixture()).status_code==200
    prefs={'days':3,'goal':'maintenance','dietary_type':'vegan','allergies':'глютен'}
    assert client.put('/api/meal-preferences',headers=h,json=prefs).status_code==200
    assert client.get('/api/meal-plan/today',headers=h).json()=={'finished':False,'meals':[],'restrictions_changed':True}
    assert client.put('/api/meal-plan/today/0',headers=h,json={'completed':True}).status_code==409
    updated=versioned_meal_fixture(1)
    assert client.put('/api/meal-plan',headers=h,json=updated).status_code==200
    current=client.get('/api/meal-plan/today',headers=h).json()
    assert current['meals'] and not current.get('restrictions_changed')


def test_bot_does_not_recommend_stale_menu_or_tomorrow_prep(client):
    from datetime import datetime
    from backend.bot.reminders import plan_reminders
    from backend.database.db import SessionLocal
    from backend.database.models import User
    from backend.core import clock

    h=new_user_headers()
    grant_pro(client,h)
    assert client.post('/api/consent',headers=h,json={'health':True}).status_code==200
    meal={'id':'synthetic','name':'Тестовое блюдо','meal':'dinner','ingredients':[{'grams':300}],
          'nutrition':{'kcal':300,'protein_g':20,'fat_g':10,'carbs_g':30}}
    seed_legacy_meal_plan(client,h,{'input':{'allergies':'','cookingMode':'daily'},
      'plan':{'days':[{'day':1,'meals':[meal]},{'day':2,'meals':[meal]}],'shopping':[],'warnings':[]}})
    uid=client.post('/api/auth',headers=h).json()['id']
    morning=datetime.combine(clock.today(),datetime.strptime('08:31','%H:%M').time())
    evening=datetime.combine(clock.today(),datetime.strptime('20:31','%H:%M').time())
    async def reminders(now):
        async with SessionLocal() as s:
            user=await s.get(User,uid)
            return await plan_reminders(s,user,now)
    assert client.portal.call(reminders,morning)
    assert client.portal.call(reminders,evening)
    assert client.put('/api/meal-preferences',headers=h,json={'days':3,'goal':'maintenance','dietary_type':'vegan','allergies':'орехи'}).status_code==200
    assert client.portal.call(reminders,morning)==[]
    assert client.portal.call(reminders,evening)==[]
