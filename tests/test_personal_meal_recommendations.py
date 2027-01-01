"""Adaptive ideas are safe, owner-scoped, and use today's recorded values."""
from datetime import timedelta

from conftest import PROFILE, new_user_headers
from backend.core import clock


def user(client, *, profile=None, prefs=None):
    h = new_user_headers()
    assert client.post('/api/consent', headers=h, json={'health': True}).status_code == 200
    assert client.put('/api/profile', headers=h, json={**PROFILE, **(profile or {})}).status_code == 200
    if prefs:
        result = client.put('/api/meal-preferences', headers=h, json={'days': 7, 'goal': 'weight_loss', **prefs})
        assert result.status_code == 200, result.text
    return h


def options(client, h, meal='dinner'):
    result = client.get('/api/suggest/meal', headers=h, params={'meal_type': meal})
    assert result.status_code == 200, result.text
    return result.json()


def test_remaining_norm_uses_immutable_logged_nutrition_after_catalog_edit(client, seeded):
    h = user(client)
    original = dict(name='Historical QA plate', kcal=100, protein_g=10, fat_g=2, carbs_g=10)
    p = client.post('/api/products', headers=h, json=original).json()
    before = options(client, h)
    assert client.post('/api/food-logs', headers=h, json={'product_id':p['id'],'amount_g':200,'meal_type':'lunch'}).status_code == 200
    logged = options(client,h)
    assert logged['kcal_left'] == before['kcal_left'] - 200
    changed = client.post('/api/products', headers=h, json={**original,'kcal':250,'protein_g':20,'fat_g':10,'carbs_g':20}).json()
    assert changed['id'] == p['id']
    assert options(client,h)['kcal_left'] == logged['kcal_left']
    assert options(client,h)['protein_left'] == logged['protein_left']


def test_unknown_allergen_blocks_automatic_ideas_not_manual_log(client, seeded):
    h = user(client,prefs={'allergies':'неизвестный QA аллерген'})
    response=options(client,h)
    assert response['options'] == []
    assert response['status']=='unresolved_restrictions'
    assert response['note']


def test_diet_and_profile_allergies_are_applied_to_history_and_generic_ideas(client, seeded):
    h=user(client,profile={'allergies':['dairy']},prefs={'dietary_type':'vegan','allergies':'глютен','disliked':'рис'})
    # A user's previously eaten food is NOT evidence of suitability after a new restriction.
    p=client.post('/api/products',headers=h,json={'name':'Chicken dairy QA','kcal':150,'protein_g':20,'fat_g':5,'carbs_g':5}).json()
    assert client.post('/api/food-logs',headers=h,json={'product_id':p['id'],'amount_g':330,'meal_type':'dinner','day':(clock.today()-timedelta(days=1)).isoformat()}).status_code == 200
    r=options(client,h)
    assert r['restrictions_active'] is True
    assert r['status']=='ok' and r['options'],r
    allowed={'Чечевица варёная','Тофу','Капуста брокколи на пару','Гречка варёная','Фасоль красная варёная','Фасоль белая варёная','Картофель варёный','Огурец','Помидор','Масло оливковое','Яблоко','Банан'}
    assert all(i['name'] in allowed for o in r['options'] for i in o['items']),r
    assert all(o['kcal'] <= r['kcal_left'] for o in r['options'])


def test_incomplete_targets_explicit_and_no_over_budget_idea(client, seeded):
    h = new_user_headers()
    r=options(client,h)
    assert r['status']=='profile_required' and r['options']==[] and r['note']
