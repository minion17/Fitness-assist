"""Owner-only reversible removal of manually built programs."""
from conftest import new_user_headers


def create_custom(client, owner):
    exercise = client.get('/api/exercises').json()[0]
    draft = {'name': 'Моя тестовая программа', 'days': [{'name': 'Тренировка A', 'exercises': [
        {'exercise_id': exercise['id'], 'sets': 3, 'reps': '8', 'rest_seconds': 60}
    ]}]}
    result = client.post('/api/programs', json=draft, headers=owner)
    assert result.status_code == 200, result.text
    return draft, result.json(), exercise['id']


def test_archive_own_selected_custom_and_restore_preserving_history(client, seeded):
    owner, other = new_user_headers(), new_user_headers()
    draft, program, exercise_id = create_custom(client, owner)
    pid, did = program['id'], program['days'][0]['id']
    log = client.post('/api/workout-logs', json={'program_day_id': did}, headers=owner).json()['id']
    assert client.post(f'/api/workout-logs/{log}/sets', json={
        'exercise_id': exercise_id, 'set_number': 1, 'reps': 8, 'weight_kg': 0
    }, headers=owner).status_code == 200
    assert client.post(f'/api/workout-logs/{log}/complete', headers=owner).status_code == 200
    assert client.put('/api/settings', json={'program_id': pid}, headers=owner).status_code == 200

    assert client.post(f'/api/programs/{pid}/archive', headers=other).status_code == 404
    assert client.post(f'/api/programs/{pid}/restore', headers=other).status_code == 404
    result = client.post(f'/api/programs/{pid}/archive', headers=owner)
    assert result.status_code == 200, result.text
    assert result.json() == {'id': pid, 'program_id': None}
    assert client.get('/api/settings', headers=owner).json()['program_id'] is None
    assert pid not in [p['id'] for p in client.get('/api/programs', headers=owner).json()]
    assert client.get('/api/programs/archive', headers=other).json() == []
    assert client.get('/api/programs/archive', headers=owner).json()[0]['id'] == pid
    assert client.put('/api/settings', headers=owner, json={'program_id': pid}).status_code == 404
    assert client.put(f'/api/programs/{pid}', headers=owner, json=draft).status_code == 404
    assert client.post('/api/workout-logs', headers=owner, json={'program_day_id': did}).status_code == 404
    assert client.get(f'/api/workout-logs/{log}', headers=owner).json()['sets'][0]['reps'] == 8
    assert client.post(f'/api/programs/{pid}/archive', headers=owner).status_code == 200

    restored = client.post(f'/api/programs/{pid}/restore', headers=owner)
    assert restored.status_code == 200, restored.text
    assert restored.json()['days'][0]['id'] == did
    assert restored.json()['days'][0]['exercises'][0]['exercise_id'] == exercise_id
    assert client.get('/api/settings', headers=owner).json()['program_id'] is None
    assert client.get('/api/programs/archive', headers=owner).json() == []
    assert client.post(f'/api/programs/{pid}/restore', headers=owner).status_code == 200


def test_archive_never_changes_stock_or_an_unrelated_selection(client, seeded):
    owner = new_user_headers()
    stock = client.get('/api/programs').json()[0]['id']
    assert client.post(f'/api/programs/{stock}/archive', headers=owner).status_code == 404
    assert client.post(f'/api/programs/{stock}/restore', headers=owner).status_code == 404
    assert client.put('/api/settings', json={'program_id': stock}, headers=owner).status_code == 200
    _, program, _ = create_custom(client, owner)
    result = client.post(f"/api/programs/{program['id']}/archive", headers=owner)
    assert result.status_code == 200, result.text
    assert result.json()['program_id'] == stock
    assert client.get('/api/settings', headers=owner).json()['program_id'] == stock
