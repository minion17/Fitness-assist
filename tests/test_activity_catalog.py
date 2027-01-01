"""Cardio reference, recovery routines and scale-free education stay separate from strength sets."""
from pathlib import Path
import json
import math

import pytest

from backend.core.activity_catalog import activity_catalog, estimate_activity_energy
from backend.bot import faq

ROOT = Path(__file__).resolve().parents[1]


def test_catalog_ids_resolve_without_duplicates():
    exercises = [*json.loads((ROOT / 'content/exercises/exercises.json').read_text()),
                 *json.loads((ROOT / 'content/exercises/translated_exercises.json').read_text())]
    catalog = activity_catalog()
    ids = {e['source_id']: e for e in exercises if e.get('source_id')}
    for key in ('NEXTLY_OutdoorWalking', 'NEXTLY_OutdoorRunning', 'NEXTLY_PoolSwimming'):
        assert ids[key]['category'] == 'cardio'
        assert len([e for e in exercises if e.get('source_id') == key]) == 1
    assert len({a['id'] for a in catalog['cardio']}) == len(catalog['cardio'])
    assert len(catalog['cardio']) >= 9
    for a in catalog['cardio']:
        assert all(ids[id]['category'] == 'cardio' for id in a['exercise_source_ids'])
        assert a['measurement'] == 'duration'
        assert len({v['code'] for v in a['variants']}) == len(a['variants'])
        for v in a['variants']:
            assert 1 <= v['met'] <= 25 and len(v['code']) == 5
            assert v['source_url'].startswith('https://pacompendium.com/')


def test_routines_are_low_dose_timed_separate_and_refer_to_exercise_catalog():
    catalog = activity_catalog()
    exercises = {e.get('source_id'): e for name in ('exercises.json', 'translated_exercises.json')
                 for e in json.loads((ROOT / 'content/exercises' / name).read_text())}
    assert {r['name'] for r in catalog['routines']} == {'Зарядка', 'Перед сном', 'Разминка', 'Заминка', 'Мобильность · всё тело', 'Растяжка · фитбол', 'Самомассаж · ролик'}
    for routine in catalog['routines']:
        assert routine['session_type'] == 'mobility_recovery'
        assert routine['strength_sets'] is False
        assert 240 <= routine['duration_seconds'] <= 900
        assert routine['duration_seconds'] == sum(s['duration_seconds'] for s in routine['steps'])
        assert all(s['exercise_source_id'] in exercises and 15 <= s['duration_seconds'] <= 300 for s in routine['steps'])
        assert all('sets' not in s and 'weight_kg' not in s and 'reps' not in s for s in routine['steps'])
        assert all(s['intensity'] in ('very_light', 'light') for s in routine['steps'])
    stock = json.loads((ROOT / 'content/programs/programs.json').read_text())
    assert not {r['name'] for r in catalog['routines']} & {p['name'] for p in stock}


def test_reference_energy_gross_net_and_no_fake_defaults():
    e = estimate_activity_energy('walking_outdoor', '17190', 1800, 80, 30)
    assert e['method'] == 'adult_compendium_2024'
    assert e['gross_kcal'] == 152 and e['active_kcal'] == 112
    assert e['met'] == 3.8 and e['estimated'] is True
    for mass, age in ((None, 30), (80, None), (80, 18), (80, 60)):
        assert estimate_activity_energy('walking_outdoor', '17190', 1800, mass, age)['gross_kcal'] is None
    assert estimate_activity_energy('walking_outdoor', None, 1800, 80, 30)['gross_kcal'] is None
    with pytest.raises(ValueError):
        estimate_activity_energy('walking_outdoor', '01010', 1800, 80, 30)
    for duration in (-1, 0, math.nan, math.inf, True, 90000):
        with pytest.raises(ValueError):
            estimate_activity_energy('walking_outdoor', '17190', duration, 80, 30)
    for weight in (-1, math.nan, math.inf, True, 9999):
        with pytest.raises(ValueError):
            estimate_activity_energy('walking_outdoor', '17190', 1800, weight, 30)


def test_cardio_faq_uses_stable_links_and_question_routing():
    items = [i for i in faq.shown() if i['topic'] == 'cardio_recovery']
    assert len(items) >= 8
    for item in items:
        assert item['src_url'].startswith('https://')
        assert faq.find(item['q'])['id'] == item['id']
    assert faq.find('сколько калорий сжигает кардио')['topic'] == 'cardio_recovery'
    assert faq.find('кардио вместе с силовыми')['topic'] == 'cardio_recovery'


def test_reference_endpoints_are_read_only_and_validate_body():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from backend.api.activity_reference import router
    app = FastAPI()
    app.include_router(router, prefix='/api')
    client = TestClient(app)
    assert client.get('/api/activity-catalog').json() == activity_catalog()
    payload = dict(activity_id='walking_outdoor', variant_code='17190',
                   duration_seconds=1800, weight_kg=80, age=30)
    assert client.post('/api/activity-energy/estimate', json=payload).json()['active_kcal'] == 112
    for invalid in ({**payload, 'duration_seconds': True}, {**payload, 'weight_kg': 0},
                    {**payload, 'variant_code': 'invalid'}, {**payload, 'user_id': 123}):
        assert client.post('/api/activity-energy/estimate', json=invalid).status_code == 422
    assert client.post('/api/activity-energy/estimate', json={**payload, 'weight_kg': None}).json()['active_kcal'] is None


def test_equipment_routines_are_grounded_in_catalog_with_curated_safe_technique():
    catalog = activity_catalog()
    routines = {r['id']: r for r in catalog['routines']}
    assert routines['mobility']['equipment'] == []
    assert routines['fitball_stretch']['equipment'] == ['Фитбол']
    assert routines['foam_roller']['equipment'] == ['Ролик']
    assert {'Torso_Rotation', 'Chest_Stretch_on_Stability_Ball', 'Hug_A_Ball'} <= {s['exercise_source_id'] for s in routines['fitball_stretch']['steps']}
    foam = routines['foam_roller']
    assert {'Calves-SMR', 'Hamstring-SMR', 'Quadriceps-SMR'} <= {s['exercise_source_id'] for s in foam['steps']}
    assert all(s['exercise_source_id'] not in {'Lower_Back-SMR', 'Neck-SMR'} for s in foam['steps'])
    for routine in (routines['fitball_stretch'], foam):
        assert routine['source_url'].startswith('https://')
        for s in routine['steps']:
            assert s.get('technique_override') and s['description'] == s['technique_override']
