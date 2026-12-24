from conftest import PROFILE, grant_pro, new_user_headers


def test_plan_meal_confirmation_is_idempotent_and_reversible(client):
    headers = new_user_headers()
    grant_pro(client, headers)
    client.post('/api/consent', headers=headers, json={'health': False})
    meal = {'id': 'test', 'name': 'Тестовый обед', 'meal': 'lunch', 'ingredients': [{'grams': 200}], 'nutrition': {'kcal': 300, 'protein_g': 25, 'fat_g': 10, 'carbs_g': 30}}
    body = {'input': {'allergies': ''}, 'plan': {'days': [{'day': 1, 'meals': [meal]}], 'shopping': [], 'warnings': []}}
    assert client.put('/api/meal-plan', headers=headers, json=body).status_code == 200
    assert client.get('/api/meal-plan/today', headers=headers).json()['meals'][0]['completed'] is False
    for _ in range(2):
        assert client.put('/api/meal-plan/today/0', headers=headers, json={'completed': True}).status_code == 200
    diary = client.get('/api/food-logs', headers=headers).json()
    assert len(diary['items']) == 1
    assert diary['totals']['kcal'] == 300
    assert diary['items'][0]['meal_type'] == 'lunch'
    assert client.get('/api/meal-plan/today', headers=headers).json()['meals'][0]['completed'] is True
    assert client.put('/api/meal-plan/today/0', headers=headers, json={'completed': False}).status_code == 200
    assert client.get('/api/food-logs', headers=headers).json()['items'] == []
    assert client.get('/api/meal-plan/today', headers=headers).json()['meals'][0]['completed'] is False


def test_family_plan_tells_about_the_shared_shopping_list_once(client):
    from sqlalchemy import func, select

    from backend.database.db import SessionLocal
    from backend.database.models import Outbox

    headers = new_user_headers()
    grant_pro(client, headers)
    client.post('/api/consent', headers=headers, json={'health': False})
    plan = {'days': [], 'shopping': [{'product': 'Гречка', 'grams': 500}], 'warnings': []}

    async def tips():
        async with SessionLocal() as s:
            return await s.scalar(select(func.count()).where(Outbox.kind == 'shoptip'))
    before = client.portal.call(tips)
    client.put('/api/meal-plan', headers=headers, json={'input': {'allergies': '', 'persons': 1}, 'plan': plan})
    assert client.portal.call(tips) == before  # for one: no family chat to share with
    for _ in range(2):
        client.put('/api/meal-plan', headers=headers, json={'input': {'allergies': '', 'persons': 3}, 'plan': plan})
    assert client.portal.call(tips) == before + 1  # a family plan: told once


def test_plan_snack_goes_to_the_diary_and_the_bot_reminds_before_the_plan_ends(client):
    from datetime import datetime, timedelta

    from backend.bot.reminders import collect
    from backend.database.db import SessionLocal

    headers = new_user_headers()
    grant_pro(client, headers)
    client.post('/api/consent', headers=headers, json={'health': False})
    assert client.put('/api/profile', headers=headers, json=PROFILE).status_code == 200
    snack = {'id': 'kefir-banana', 'name': 'Кефир с бананом', 'meal': 'snack', 'ingredients': [{'grams': 420}], 'nutrition': {'kcal': 280, 'protein_g': 9, 'fat_g': 8, 'carbs_g': 40}}
    plan = {'days': [{'day': 1, 'meals': [snack]}, {'day': 2, 'meals': [snack]}], 'shopping': [], 'warnings': []}
    assert client.put('/api/meal-plan', headers=headers, json={'input': {'allergies': ''}, 'plan': plan}).status_code == 200
    assert client.put('/api/meal-plan/today/0', headers=headers, json={'completed': True}).status_code == 200
    item = client.get('/api/food-logs', headers=headers).json()['items'][0]
    assert item['meal_type'] == 'snack' and item['snack_slot'] == '16:00'

    me = client.post('/api/auth', headers=headers).json()
    evening = datetime.now().astimezone().replace(hour=18, minute=31, second=0, microsecond=0)

    async def run(at):
        async with SessionLocal() as s:
            return [(t, b) for c, t, _, b in await collect(s, at) if c == me['telegram_id']]
    sent = client.portal.call(run, evening)  # today is day 1 of 2: tomorrow is the last
    ending = [x for x in sent if 'последний день рациона' in x[0]]
    assert ending and ending[0][1] == [('Составить следующий рацион', 'app:open=renew'), ('Повторить эти блюда', 'app:open=plan')]
    assert not [x for x in client.portal.call(run, evening + timedelta(minutes=5)) if 'последний день рациона' in x[0]]  # once



def test_next_plan_waits_for_the_current_one_and_the_bot_walks_through_the_days(client):
    from datetime import date, datetime, timedelta

    from backend.bot.reminders import collect
    from backend.database.db import SessionLocal

    headers = new_user_headers()
    grant_pro(client, headers)
    client.post('/api/consent', headers=headers, json={'health': False})
    assert client.put('/api/profile', headers=headers, json=PROFILE).status_code == 200
    meal = lambda name, slot, repeat=False: {'id': name, 'name': name, 'meal': slot, 'repeat': repeat, 'ingredients': [{'grams': 300}],  # noqa: E731
                                              'nutrition': {'kcal': 500, 'protein_g': 30, 'fat_g': 15, 'carbs_g': 60}}
    first = {'days': [{'day': 1, 'meals': [meal('Овсянка', 'breakfast'), meal('Суп', 'lunch'), meal('Плов', 'dinner')]},
                      {'day': 2, 'meals': [meal('Овсянка', 'breakfast'), meal('Плов', 'lunch', True), meal('Гуляш', 'dinner')]}],
             'shopping': [], 'warnings': []}
    second = {'days': [{'day': 1, 'meals': [meal('Сырники', 'breakfast')]}], 'shopping': [], 'warnings': []}
    today = date.today()
    assert client.put('/api/meal-plan', headers=headers, json={'input': {'allergies': '', 'cookingMode': 'daily'}, 'plan': first}).status_code == 200
    # saved for the day after the current one ends: the current one keeps its days
    assert client.put('/api/meal-plan', headers=headers, json={'input': {'allergies': ''}, 'plan': second, 'start': (today + timedelta(days=2)).isoformat()}).status_code == 200
    got = client.get('/api/meal-plan', headers=headers).json()
    assert got['plan'] == first and got['next_start'] == (today + timedelta(days=2)).isoformat()
    assert client.get('/api/meal-plan/today', headers=headers).json()['meals'][0]['name'] == 'Овсянка'
    assert client.put('/api/meal-plan', headers=headers, json={'input': {'allergies': ''}, 'plan': second, 'start': (today + timedelta(days=30)).isoformat()}).status_code == 422

    me = client.post('/api/auth', headers=headers).json()
    at = lambda h, m: datetime.now().astimezone().replace(hour=h, minute=m, second=0, microsecond=0)  # noqa: E731

    async def run(when):
        async with SessionLocal() as s:
            return [t for c, t, _, _ in await collect(s, when) if c == me['telegram_id']]
    morning = [t for t in client.portal.call(run, at(8, 31)) if 'Сегодня по рациону' in t]
    assert morning and 'Завтрак: Овсянка' in morning[0] and 'Ужин: Плов' in morning[0]
    evening = [t for t in client.portal.call(run, at(20, 31)) if t.startswith('🍳')]
    assert evening == ['🍳 Завтра на ужин «Гуляш». Готовь сразу 2 порции: вторая — обед на следующий день.']
    assert not [t for t in client.portal.call(run, at(18, 31)) if 'последний день рациона' in t]  # the next one already waits

    # a plan that starts later: the diary says when
    other = new_user_headers()
    grant_pro(client, other)
    client.post('/api/consent', headers=other, json={'health': False})
    client.put('/api/meal-plan', headers=other, json={'input': {'allergies': ''}, 'plan': second, 'start': (today + timedelta(days=1)).isoformat()})
    assert client.get('/api/meal-plan/today', headers=other).json() == {'finished': False, 'upcoming': (today + timedelta(days=1)).isoformat(), 'meals': []}


def test_eating_out_takes_a_plan_meal_off_today_without_a_diary_entry(client):
    headers = new_user_headers()
    grant_pro(client, headers)
    client.post('/api/consent', headers=headers, json={'health': False})
    meal = {'id': 'test', 'name': 'Обед', 'meal': 'lunch', 'ingredients': [{'grams': 200}], 'nutrition': {'kcal': 300, 'protein_g': 25, 'fat_g': 10, 'carbs_g': 30}}
    client.put('/api/meal-plan', headers=headers, json={'input': {'allergies': ''}, 'plan': {'days': [{'day': 1, 'meals': [meal]}], 'shopping': [], 'warnings': []}})
    client.put('/api/meal-plan/today/0', headers=headers, json={'completed': True})
    assert client.put('/api/meal-plan/today/0', headers=headers, json={'completed': False, 'away': True}).json() == {'completed': False, 'away': True}
    got = client.get('/api/meal-plan/today', headers=headers).json()['meals'][0]
    assert got['away'] is True and got['completed'] is False
    assert client.get('/api/food-logs', headers=headers).json()['items'] == []  # the ticked portion went away with it
    client.put('/api/meal-plan/today/0', headers=headers, json={'completed': False})
    assert client.get('/api/meal-plan/today', headers=headers).json()['meals'][0]['away'] is False


def test_smaller_portion_vote_and_adherence(client):
    headers = new_user_headers()
    grant_pro(client, headers)
    client.post('/api/consent', headers=headers, json={'health': False})
    lunch = {'id': 'soup', 'name': 'Суп', 'meal': 'lunch', 'ingredients': [{'grams': 400}], 'nutrition': {'kcal': 400, 'protein_g': 20, 'fat_g': 10, 'carbs_g': 50}}
    dinner = {**lunch, 'id': 'stew', 'name': 'Рагу', 'meal': 'dinner'}
    body = {'input': {'allergies': '', 'likedRecipeIds': ['stew']}, 'plan': {'days': [{'day': 1, 'meals': [lunch, dinner]}], 'shopping': [], 'warnings': []}}
    client.put('/api/meal-plan', headers=headers, json=body)
    assert client.get('/api/stats?days=7', headers=headers).json()['plan'] is None  # nothing eaten or due yet

    assert client.put('/api/meal-plan/today/0', headers=headers, json={'completed': True, 'portion': 0.5}).status_code == 200
    item = client.get('/api/food-logs', headers=headers).json()['items'][0]
    assert item['amount_g'] == 200 and round(item['kcal']) == 200
    assert client.put('/api/meal-plan/today/1', headers=headers, json={'completed': True, 'portion': 5}).status_code == 422

    assert client.post('/api/meal-plan/vote', headers=headers, json={'recipe_id': 'stew', 'vote': 'dislike'}).json() == {'vote': 'dislike'}
    assert [m['vote'] for m in client.get('/api/meal-plan/today', headers=headers).json()['meals']] == [None, 'dislike']
    saved = client.get('/api/meal-plan', headers=headers).json()['input']
    assert saved['likedRecipeIds'] == [] and saved['dislikedRecipeIds'] == ['stew']  # the next plan leaves it out

    plan = client.get('/api/stats?days=7', headers=headers).json()['plan']
    assert plan['planned'] == 1 and plan['done'] == 1 and plan['percent'] == 100


def test_family_votes_on_the_menu_and_the_next_plan_follows(client):
    import random
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    from sqlalchemy import select

    from backend.api import groups
    from backend.bot import chat, outbox
    from backend.database.db import SessionLocal
    from backend.database.models import MenuPoll, Outbox, User
    from conftest import USER, make_init_data

    me = random.randint(5 * 10**10, 6 * 10**10)
    h = {"Authorization": f"tma {make_init_data({**USER, 'id': me, 'first_name': 'Мама'})}"}
    grant_pro(client, h)
    client.post('/api/consent', headers=h, json={'health': False})
    client.put('/api/profile', headers=h, json=PROFILE)
    client.put('/api/meal-plan', headers=h, json={'input': {'allergies': ''}, 'plan': {'days': [], 'shopping': [], 'warnings': []}})
    chat_id = -random.randint(10**12, 2 * 10**12)

    async def family():
        async with SessionLocal() as s:
            return (await groups.added(s, chat_id, "Семья", await s.scalar(select(User).where(User.telegram_id == me)))).id
    gid = client.portal.call(family)
    dishes = [{'id': 'soup', 'name': 'Суп'}, {'id': 'stew', 'name': 'Рагу'}]
    assert client.post('/api/meal-plan/poll', headers=new_user_headers(), json={'group_id': gid, 'dishes': dishes}).status_code == 404
    poll = client.post('/api/meal-plan/poll', headers=h, json={'group_id': gid, 'dishes': dishes}).json()['id']

    bot = SimpleNamespace(send_message=AsyncMock(return_value=SimpleNamespace(message_id=5)))

    async def send():
        async with SessionLocal() as s:
            await outbox.send_poll(bot, s, await s.scalar(select(Outbox).where(Outbox.kind == 'menupoll', Outbox.text == str(poll))))
            return (await s.get(MenuPoll, poll)).message_id
    assert client.portal.call(send) == 5
    args, kw = bot.send_message.call_args
    assert args[0] == chat_id and 'Суп — 👍 0 · 👎 0' in args[1]
    assert [b.callback_data for b in kw['reply_markup'].inline_keyboard[1]] == [f'mv:{poll}:1:up', f'mv:{poll}:1:down']

    def tap(who, data):
        call = SimpleNamespace(data=data, from_user=SimpleNamespace(id=who, first_name='x'),
                               message=SimpleNamespace(chat=SimpleNamespace(id=chat_id), edit_text=AsyncMock()), answer=AsyncMock())
        client.portal.call(chat.menu_vote, call)
        return call
    tap(1, f'mv:{poll}:0:up')
    tap(2, f'mv:{poll}:1:down')
    call = tap(3, f'mv:{poll}:1:down')
    assert 'Рагу — 👍 0 · 👎 2' in call.message.edit_text.call_args.args[0]
    saved = client.get('/api/meal-plan', headers=h).json()['input']
    assert saved['likedRecipeIds'] == ['soup'] and saved['dislikedRecipeIds'] == ['stew']
    assert tap(3, f'mv:{poll}:1:down').answer.call_args.args[0] == 'Голос снят'  # the same tap again takes it back
    assert tap(3, f'mv:{poll + 999}:1:down').answer.call_args.args[0] == 'Это голосование уже не найти'


def test_planned_portion_unit_keeps_base_recipe_weight(client):
    headers = new_user_headers()
    grant_pro(client, headers)
    client.post('/api/consent', headers=headers, json={'health': False})
    meal = {'id': 'portion', 'name': 'Проверка порции', 'meal': 'lunch', 'ingredients': [{'grams': 200}],
            'nutrition': {'kcal': 320, 'protein_g': 18, 'fat_g': 10, 'carbs_g': 39}}
    assert client.put('/api/meal-plan', headers=headers, json={'input': {'allergies': ''}, 'plan': {'days': [{'day': 1, 'meals': [meal]}], 'shopping': [], 'warnings': []}}).status_code == 200
    assert client.put('/api/meal-plan/today/0', headers=headers, json={'completed': True, 'portion': 1.5}).status_code == 200
    item = client.get('/api/food-logs', headers=headers).json()['items'][0]
    assert item['qty'] == 1.5 and item['amount_g'] == 300 and item['kcal'] == 480
    assert item['product']['portion_g'] == 200
    changed = client.patch(f"/api/food-logs/{item['id']}", headers=headers, json={'amount_g': item['product']['portion_g']*2, 'qty': 2, 'unit': 'порция'}).json()
    assert changed['amount_g'] == 400 and changed['qty'] == 2 and changed['kcal'] == 640
