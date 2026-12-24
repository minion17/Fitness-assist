from conftest import grant_pro, new_user_headers


def saved(client, headers):
    r = client.get('/api/meal-plan', headers=headers).json()
    return r and {k: r[k] for k in ('input', 'plan')}


def test_saved_plan_is_private_and_requires_consent(client):
    first, second = new_user_headers(), new_user_headers()
    body = {'input': {'days': 1, 'calories': 2000, 'allergies': '', 'liked': '', 'disliked': ''},
            'plan': {'days': [], 'shopping': [], 'warnings': [], 'persons': 1, 'sharedMeals': [], 'basketCostRub': None, 'portionCostRub': None, 'budgetRub': None}}
    grant_pro(client, first)
    assert client.get('/api/meal-plan', headers=first).json() is None
    assert client.put('/api/meal-plan', headers=first, json=body).status_code == 403
    client.post('/api/consent', headers=first, json={'health': False})
    assert client.put('/api/meal-plan', headers=first, json=body).json() == body
    assert saved(client, first) == body
    assert client.get('/api/meal-plan', headers=second).json() is None
    with_allergy = {**body, 'input': {**body['input'], 'allergies': 'орехи'}}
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
    body = {'input': {'days': 1, 'calories': 2000, 'allergies': '', 'liked': '', 'disliked': ''},
            'plan': {'days': [], 'shopping': [], 'warnings': [], 'persons': 1, 'sharedMeals': [], 'basketCostRub': None, 'portionCostRub': None, 'budgetRub': None}}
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
    assert client.put('/api/meal-plan', headers=headers, json=body).status_code == 200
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
