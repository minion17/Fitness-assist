from datetime import timedelta

from conftest import new_user_headers
from backend.core import clock


def test_habit_history_period_ownership_archive_and_restore(client):
    h = new_user_headers()
    other = new_user_headers()
    today = clock.today()
    assert client.get('/api/habits/history?days=7', headers=h).json()['habits'] == []
    habit = client.post('/api/habits', headers=h, json={'title': 'Read'}).json()[0]
    hid = habit['id']
    other_habit = client.post('/api/habits', headers=other, json={'title': 'Other'}).json()[0]['id']
    client.post(f'/api/habits/{other_habit}/check', headers=other, json={'done': True})
    client.post(f'/api/habits/{hid}/check', headers=h, json={'done': True, 'day': (today-timedelta(days=1)).isoformat()})
    client.post(f'/api/habits/{hid}/check', headers=h, json={'done': True})
    data = client.get('/api/habits/history?days=7', headers=h).json()
    assert data['dates'][0] == (today-timedelta(days=6)).isoformat()
    assert data['dates'][-1] == today.isoformat()
    assert len(data['dates']) == 7
    assert data['habits'] == [{'id': hid, 'title': 'Read', 'emoji': '✅', 'archived': False,
                               'checked_dates': [(today-timedelta(days=1)).isoformat(), today.isoformat()], 'streak': 2,
                               'known_from': today.isoformat(), 'eligible_dates': [], 'eligible': 0, 'completed': 0, 'percent': None}]
    assert data['today_done'] == 1 and data['today_total'] == 1
    assert len(client.get('/api/habits/history?days=31', headers=h).json()['dates']) == 31
    assert len(client.get('/api/habits/history?days=366', headers=h).json()['dates']) == 366
    assert client.get('/api/habits/history?days=367', headers=h).status_code == 422
    client.delete(f'/api/habits/{hid}', headers=h)
    data = client.get('/api/habits/history?days=30', headers=h).json()
    assert len(data['dates']) == 30
    assert data['habits'][0]['archived'] is True
    assert data['habits'][0]['streak'] is None
    assert len(data['habits'][0]['checked_dates']) == 2
    assert data['today_done'] == data['today_total'] == 0
    client.post(f'/api/habits/{hid}/restore', headers=h)
    data = client.get('/api/habits/history?days=90', headers=h).json()
    assert len(data['dates']) == 90
    assert data['habits'][0]['streak'] == 2
    client.post(f'/api/habits/{hid}/check', headers=h, json={'done': False})
    assert client.get('/api/habits/history?days=7', headers=h).json()['today_done'] == 0


def test_habit_history_selected_period_filters_old_and_future_marks(client):
    from backend.database.db import SessionLocal
    from backend.database.models import Habit, HabitCheck

    h = new_user_headers()
    hid = client.post('/api/habits', headers=h, json={'title': 'Walk'}).json()[0]['id']
    today = clock.today()

    async def seed_dates():
        async with SessionLocal() as s:
            habit = await s.get(Habit, hid)
            for offset in (0, 6, 7, 29, 30, 89, 90, -1):
                s.add(HabitCheck(habit_id=hid, user_id=habit.user_id, day=today-timedelta(days=offset)))
            await s.commit()

    client.portal.call(seed_dates)
    expected = {7: [6, 0], 30: [29, 7, 6, 0], 90: [89, 30, 29, 7, 6, 0]}
    for period, offsets in expected.items():
        marks = client.get(f'/api/habits/history?days={period}', headers=h).json()['habits'][0]['checked_dates']
        assert marks == [(today-timedelta(days=offset)).isoformat() for offset in offsets]


def test_prospective_eligibility_no_legacy_guess_and_archive_restore(client, monkeypatch):
    from backend.database.db import SessionLocal
    from backend.database.models import Habit, HabitCheck

    h = new_user_headers()
    uid = client.post('/api/auth', headers=h).json()['id']
    base = clock.today()
    now = [base]
    monkeypatch.setattr(clock, 'today', lambda: now[0])

    async def legacy():
        async with SessionLocal() as s:
            habit = Habit(user_id=uid, title='Legacy', emoji='📖')
            s.add(habit)
            await s.flush()
            s.add(HabitCheck(habit_id=habit.id, user_id=uid, day=base-timedelta(days=3)))
            await s.commit()
            return habit.id

    a = client.portal.call(legacy)
    client.get('/api/habits', headers=h)  # initial observation is today's date, not guessed based on created_at
    assert client.post(f'/api/habits/{a}/check', headers=h, json={'done': True}).status_code == 200
    data = client.get('/api/habits/history?days=30', headers=h).json()
    assert data['habits'][0]['known_from'] == base.isoformat()
    assert data['habits'][0]['checked_dates'] == [(base-timedelta(days=3)).isoformat(), base.isoformat()]
    assert data['percent'] is None and data['eligible'] == 0
    assert data['today_done'] == data['today_total'] == 1
    now[0] = base + timedelta(days=1)
    b = next(x['id'] for x in client.post('/api/habits', headers=h, json={'title': 'New'}).json() if x['title'] == 'New')
    client.post(f'/api/habits/{b}/check', headers=h, json={'done': True})
    # Legacy missed day 1; day 2 gets archived without check and must not be a missed day.
    now[0] = base + timedelta(days=2)
    client.delete(f'/api/habits/{a}', headers=h)
    # A checked archive day still counts as a successful day.
    client.post(f'/api/habits/{b}/check', headers=h, json={'done': True})
    client.delete(f'/api/habits/{b}', headers=h)
    now[0] = base + timedelta(days=4)
    client.post(f'/api/habits/{a}/restore', headers=h)
    client.post(f'/api/habits/{a}/check', headers=h, json={'done': True})
    now[0] = base + timedelta(days=5)
    client.post(f'/api/habits/{a}/check', headers=h, json={'done': True})
    data = client.get('/api/habits/history?days=30', headers=h).json()
    by_id = {row['id']: row for row in data['habits']}
    assert by_id[a]['eligible_dates'] == [(base + timedelta(days=i)).isoformat() for i in (0,1,4)]
    assert by_id[a]['completed'] == 2 and by_id[a]['eligible'] == 3 and by_id[a]['percent'] == 67
    assert by_id[b]['eligible_dates'] == [(base + timedelta(days=i)).isoformat() for i in (1,2)]
    assert by_id[b]['completed'] == by_id[b]['eligible'] == 2 and by_id[b]['percent'] == 100
    assert data['eligible_calendar_days'] == 4 and data['completed'] == 4 and data['eligible'] == 5 and data['percent'] == 80
    assert data['today_done'] == data['today_total'] == 1
