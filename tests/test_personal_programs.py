from conftest import grant_pro, new_user_headers


def test_personal_program_creation_editing_and_privacy(client, seeded):
    owner, other = new_user_headers(), new_user_headers()
    exercise = client.get('/api/exercises').json()[0]
    data = {'name': 'Моя программа', 'days': [{'name': 'День 1', 'exercises': [
        {'exercise_id': exercise['id'], 'sets': 3, 'reps': '8–12', 'rest_seconds': 60}
    ]}]}
    created = client.post('/api/programs', json=data, headers=owner)
    assert created.status_code == 200, created.text
    program = created.json()
    assert program['name'] == 'Моя программа'
    assert program['days'][0]['exercises'][0]['exercise_id'] == exercise['id']
    pid = program['id']
    assert pid in [p['id'] for p in client.get('/api/programs', headers=owner).json()]
    assert pid not in [p['id'] for p in client.get('/api/programs', headers=other).json()]
    assert pid not in [p['id'] for p in client.get('/api/programs').json()]
    assert client.put('/api/programs/' + str(pid), json=data, headers=other).status_code == 404
    assert client.put('/api/settings', json={'program_id': pid}, headers=other).status_code == 404
    data['name'] = 'Обновлённая программа'
    data['days'][0]['id'] = program['days'][0]['id']
    updated = client.put('/api/programs/' + str(pid), json=data, headers=owner)
    assert updated.status_code == 200, updated.text
    assert updated.json()['name'] == 'Обновлённая программа'
    assert updated.json()['days'][0]['id'] == program['days'][0]['id']
    assert client.put('/api/settings', json={'program_id': pid}, headers=owner).status_code == 200
    day_id = updated.json()['days'][0]['id']
    assert client.post('/api/workout-logs', json={'program_day_id': day_id}, headers=other).status_code == 404
    workout = client.post('/api/workout-logs', json={'program_day_id': day_id}, headers=owner)
    assert workout.status_code == 200
    log_id = workout.json()['id']
    logged = client.post(f'/api/workout-logs/{log_id}/sets', json={
        'exercise_id': exercise['id'], 'set_number': 1, 'reps': 10, 'weight_kg': 0,
    }, headers=owner)
    assert logged.status_code == 200
    assert client.post(f'/api/workout-logs/{log_id}/complete', headers=owner).status_code == 200


def test_custom_exercise_timed_sets_and_superset(client, seeded):
    owner, other = new_user_headers(), new_user_headers()
    created = client.post('/api/exercises', headers=owner, json={'name': 'Моя планка с гирей'})
    assert created.status_code == 200, created.text
    exercise_id = created.json()['id']
    assert exercise_id in [x['id'] for x in client.get('/api/exercises', headers=owner).json()]
    assert exercise_id not in [x['id'] for x in client.get('/api/exercises', headers=other).json()]
    item = {'exercise_id': exercise_id, 'sets': 3, 'reps': '45', 'rest_seconds': 30, 'unit': 'seconds', 'superset': 1}
    data = {'name': 'Тест суперсета', 'days': [{'name': 'День 1', 'exercises': [item, item]}]}
    assert client.post('/api/programs', headers=other, json=data).status_code == 422
    created = client.post('/api/programs', headers=owner, json=data)
    assert created.status_code == 200, created.text
    day = created.json()['days'][0]
    assert [x['superset'] for x in day['exercises']] == [1, 1]
    assert day['exercises'][0]['unit'] == 'seconds'
    log = client.post('/api/workout-logs', headers=owner, json={'program_day_id': day['id']}).json()['id']
    result = client.post(f'/api/workout-logs/{log}/sets', headers=owner, json={'exercise_id': exercise_id, 'set_number': 1, 'duration_seconds': 45, 'weight_kg': 0})
    assert result.status_code == 200, result.text


def test_personal_program_preserves_planned_weights(client, seeded):
    owner = new_user_headers()
    exercise = client.get('/api/exercises').json()[0]
    item = {'exercise_id': exercise['id'], 'sets': 3, 'reps': '10', 'rest_seconds': 60, 'planned_weights': [20, 25, None]}
    created = client.post('/api/programs', headers=owner, json={'name': 'План весов', 'days': [{'name': 'День', 'exercises': [item]}]})
    assert created.status_code == 200, created.text
    assert created.json()['days'][0]['exercises'][0]['planned_weights'] == [20, 25, None]
    pid = created.json()['id']
    assert next(p for p in client.get('/api/programs', headers=owner).json() if p['id'] == pid)['days'][0]['exercises'][0]['planned_weights'] == [20, 25, None]


def test_kettlebell_circuit_catalog(client, seeded):
    programs = client.get('/api/programs').json()
    circuit = next(p for p in programs if p['name'] == 'Гиря · интервальная круговая')
    exercises = circuit['days'][0]['exercises']
    assert len(exercises) == 4
    assert all(e['superset'] == 1 and e['sets'] == 3 and e['unit'] == 'seconds' for e in exercises)
    assert exercises[0]['name'] == 'Махи гирей двумя руками'
    assert exercises[-1]['rest_seconds'] == 90


def test_kettlebell_full_body_has_three_kettlebell_days(client, seeded):
    programs = client.get('/api/programs').json()
    full = next(p for p in programs if p['name'] == 'Гиря · всё тело')
    assert len(full['days']) == 3
    exercises = {e['id']: e for e in client.get('/api/exercises').json()}
    for day in full['days']:
        assert len(day['exercises']) >= 4
        assert all('Гиря' in exercises[item['exercise_id']]['equipment'] for item in day['exercises'])
    names = [[item['name'] for item in day['exercises']] for day in full['days']]
    assert all(len(x) == len(set(x)) for x in names)
    assert names[0] == names[1] == names[2]  # repeated movement roles permit measurable progression


def test_seed_updates_legacy_kettlebell_program_without_changing_day_ids(client, seeded):
    async def exercise_migration():
        from sqlalchemy import select
        from sqlalchemy.orm import selectinload
        from backend.database.db import SessionLocal
        from backend.database.models import Exercise, Program, ProgramDay, ProgramExercise
        from backend.seed.import_data import import_programs

        import json
        from pathlib import Path
        legacy=next(p for p in json.loads((Path(__file__).resolve().parents[1]/"content/programs/stock_revision_20261222.json").read_text())
                    if p["name"]=="Гиря · всё тело" and p["days_per_week"]==2)
        async with SessionLocal() as session:
            program = await session.scalar(select(Program).where(
                Program.name == 'Гиря · всё тело', Program.owner_user_id.is_(None)
            ).options(selectinload(Program.days).selectinload(ProgramDay.items)))
            exercise_ids = dict((await session.execute(select(Exercise.name, Exercise.id).where(Exercise.owner_user_id.is_(None)))).all())
            program.days[:] = program.days[:2]
            program.description = legacy["description"]
            program.days_per_week = legacy["days_per_week"]
            for day, data in zip(program.days, legacy["days"]):
                day.day_name = data["day_name"]
                day.day_order = data["day_order"]
                day.items.clear()
                day.items.extend(ProgramExercise(exercise_id=exercise_ids[x["name"]],sets=x["sets"], reps=str(x["reps"]),
                    rest_seconds=x["rest_seconds"],notes=x.get("notes"),position=index+1,unit=x.get("unit","reps"),
                    superset=x.get("superset")) for index,x in enumerate(data["exercises"]))
            await session.flush()
            original_day_ids = [day.id for day in program.days]
            await import_programs(session)
            await session.flush()
            assert [day.id for day in program.days[:2]] == original_day_ids
            assert len(program.days) == 3
            assert len({item.exercise_id for day in program.days for item in day.items}) == 4
            assert all(len(day.items) == 4 for day in program.days)
            await session.rollback()
    client.portal.call(exercise_migration)


def _profile(**over):
    base = {'sex': 'male', 'birth_year': 1995, 'height_cm': 180, 'weight_kg': 80, 'activity': 'moderate', 'goal': 'muscle_gain',
            'experience': 'intermediate', 'equipment': ['bodyweight', 'dumbbells', 'barbell', 'bench', 'pullup_bar'],
            'sessions_per_week': 4, 'session_minutes': 60, 'place': 'gym_s'}
    return {**base, **over}


def test_generated_program_fits_the_person(client, seeded):
    h = new_user_headers()
    grant_pro(client, h)
    assert client.post('/api/programs/generate', headers=h).status_code == 422  # no questionnaire yet
    assert client.put('/api/profile', json=_profile(), headers=h).status_code == 200
    made = client.post('/api/programs/generate', headers=h)
    assert made.status_code == 200, made.text
    p = made.json()
    assert p['is_personal'] and len(p['days']) == 4 and [d['day_name'] for d in p['days']] == ['Верх тела A', 'Низ тела A', 'Верх тела B', 'Низ тела B']
    assert all(len(d['exercises']) >= 2 and 0 < d['estimated_minutes'] <= 60 for d in p['days'])  # audited role plan and real time budget, not arbitrary exercise quota
    owned = {e['id']: e for e in client.get('/api/exercises', headers=h).json()}
    gear = {'Штанга', 'Гантели', 'Гантель', 'Скамья', 'Турник', 'Собственный вес', 'Коврик'}
    assert all(set(owned[e['exercise_id']]['equipment']) <= gear for d in p['days'] for e in d['exercises'])
    assert client.get('/api/settings', headers=h).json()['program_id'] == p['id']
    client.post('/api/consent', headers=h, json={'health': True})  # an injury is health data: only with its consent
    # a new questionnaire rebuilds the same program: knees hurt, home, 3 short sessions
    client.put('/api/profile', json=_profile(equipment=['bodyweight'], injury='knees', sessions_per_week=3, session_minutes=30, place='home'), headers=h)
    again = client.post('/api/programs/generate', headers=h)
    assert again.status_code == 422, again.text  # no automatic injury prescription
    assert client.put('/api/profile', json=_profile(equipment=['bodyweight'], sessions_per_week=3, session_minutes=30, place='home'), headers=h).status_code == 200
    again = client.post('/api/programs/generate', headers=h)
    assert again.status_code == 200, again.text
    again = again.json()
    assert again['id'] == p['id'] and len(again['days']) == 3
    assert [d['id'] for d in again['days']] == [d['id'] for d in p['days'][:3]]
    names = ' '.join(e['name'] for d in again['days'] for e in d['exercises']).lower()
    assert 'штанг' not in names and 'гантел' not in names
    assert sum(1 for x in client.get('/api/programs', headers=h).json() if x['is_personal']) == 1
