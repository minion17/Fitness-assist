"""The bot's day: supplements with their own consent, sleep in words, and one list of undone things twice a day."""
import random
from datetime import timedelta
from types import SimpleNamespace

import pytest

from tests.conftest import make_init_data
from tests.test_backend import PROFILE, USER, FakeCall, FakeMsg, buttons_of


def someone(client, **profile):
    tg_id = random.randint(3 * 10**9, 4 * 10**9)
    h = {"Authorization": f"tma {make_init_data({**USER, 'id': tg_id})}"}
    client.put("/api/profile", headers=h, json={**PROFILE, **profile})
    return tg_id, h


def settled(client, tg_id):
    """An account a few days old: the first evening has a message of its own."""
    from sqlalchemy import update

    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import User

    async def run():
        async with SessionLocal() as s:
            await s.execute(update(User).where(User.telegram_id == tg_id).values(created_at=clock.now() - timedelta(days=5)))
            await s.commit()
    client.portal.call(run)


def due(client, tg_id, hh, mm=1):
    from datetime import datetime

    from backend.bot.reminders import collect
    from backend.database.db import SessionLocal

    async def run():
        async with SessionLocal() as s:
            return await collect(s, datetime.now().astimezone().replace(hour=hh, minute=mm, second=0, microsecond=0))
    return [(t, card, b) for c, t, card, b in client.portal.call(run) if c == tg_id]


def test_supplements_are_read_from_words():
    from backend.bot.supplements import NEW, parse

    plans, bad = parse("витамин D 2000 МЕ утром и вечером, магний 400 мг в 21:30; омега-3 на ночь в 22:45, железо 0,5 г")
    assert [(p["name"], p["dose"], p["slots"], p["times"]) for p in plans] == [
        ("Витамин D", "2000 МЕ", ["morning", "evening"], {}), ("Магний", "400 мг", ["evening"], {"evening": "21:30"}),
        ("Омега-3", "1 порция", ["night"], {"night": "22:45"}), ("Железо", "0,5 г", ["morning"], {})] and bad == []
    assert parse("утром, " + "а" * 90)[0] == [] and len(parse("утром, " + "а" * 90)[1]) == 2  # no name, too long a name
    assert NEW.match("бады: магний") and NEW.match("добавь бад цинк") and not NEW.match("добавка гречки 100 г") and not NEW.match("бадьян 5 г")


def test_supplements_need_consent_and_are_erased_with_it(client, seeded):
    from backend.bot import chat, supplements

    tg_id, h = someone(client)
    log: list = []

    def say(text):
        client.portal.call(chat.any_text, FakeMsg(tg_id, text, log))
        return log[-1]

    def tap(data, reply_to=None):
        call = FakeCall(tg_id, data, log)
        call.message.reply_to_message = reply_to and SimpleNamespace(text=reply_to)
        client.portal.call(supplements.tap, call)
        return log[-1]

    text, markup = say("бады: магний 400 мг вечером, витамин D утром")
    assert "отдельное согласие" in text and [b.callback_data for b in buttons_of(markup)] == ["sp:ok", "sp:no"]
    assert "0 из" not in say("бады")[0]  # nothing was saved without the consent
    text, markup = tap("sp:ok", "бады: магний 400 мг вечером, витамин D утром")  # the list typed before it is kept
    assert "Записал: Магний (вечер), Витамин D (утро)" in text and "0 из 2" in text
    ticks = [b.callback_data for b in buttons_of(markup) if b.callback_data.startswith("sp:t:")]
    for _ in range(2):  # a double tap stays ticked
        assert "1 из 2" in tap(ticks[0])[0]
    assert "Все БАДы на сегодня приняты" in say("принял магний")[0]
    assert "Записал: Магний (21:30)" in say("бады: магний 200 мг в 21:30")[0]  # the same name: changed, not doubled, still ticked
    text, markup = say("бады")
    assert "приняты" in text and any("21:30 · Магний · 200 мг" in b.text for b in buttons_of(markup))

    other, _ = someone(client)
    stranger = FakeCall(other, ticks[0][:-38] + "0" + ticks[0][-37:], [])
    client.portal.call(supplements.tap, stranger)
    assert "приняты" in say("бады")[0]

    tap("sp:wipe")
    tap("sp:wipe:yes")
    assert "отдельное согласие" in say("бады")[0]
    # taking the app's health consent back erases them too
    tap("sp:ok", "бады: цинк")
    client.post("/api/consent", headers=h, json={"health": False})
    assert "отдельное согласие" in say("бады")[0]


def test_drinks_are_not_supplements(client, seeded):
    from backend.bot import supplements

    tg_id, _ = someone(client)
    for text in ("выпил кофе", "съел омлет", "отметь омлет", "добавка гречки 100 г", "бады для сна помогают?"):
        assert client.portal.call(supplements.by_text, FakeMsg(tg_id, text, []), text) is False


@pytest.mark.parametrize("text,minutes", [("спал 7 часов", 420), ("сон 7,5", 450), ("Спала 6 ч 40 мин", 400), ("лёг в 23:30, встал в 7:10", 460),
                                          ("спал с 1:00 до 9:15", 495), ("спал плохо", None), ("сон 40", None), ("спаржа 200 г", None)])
def test_sleep_in_words(text, minutes):
    from backend.bot.sleep import slept_minutes

    assert slept_minutes(text) == minutes


def test_sleep_is_saved_from_the_chat(client, seeded):
    from backend.bot import chat, sleep

    tg_id, h = someone(client)
    log: list = []
    client.portal.call(chat.any_text, FakeMsg(tg_id, "спал 6,5 часов", log))
    assert log[-1][0].startswith("Сон: 6 ч 30 мин. Каким он был?")
    assert client.get("/api/checkin", headers=h).json()["sleep"] == 2
    client.portal.call(sleep.sleep_cmd, FakeMsg(tg_id, "/sleep", log))
    assert "Сегодня: 6–7 ч" in log[-1][0] and "0 из 1 ночи" in log[-1][0]


def test_one_list_of_undone_things(client, seeded, monkeypatch):
    from backend.bot import daycard, supplements, todo

    tg_id, h = someone(client, training_days=list(range(7)))
    settled(client, tg_id)
    log: list = []
    client.post("/api/habits", headers=h, json={"title": "Читать", "emoji": "📖"})
    call = FakeCall(tg_id, "sp:ok", log)
    call.message.reply_to_message = SimpleNamespace(text="бады: цинк утром, магний на ночь")
    client.portal.call(supplements.tap, call)

    [(text, card, buttons)] = due(client, tg_id, 14)
    assert all(w in text for w in ("Половина дня", "Тренировка по плану", "завтрак, обед", "Вода: 0 из", "Привычки: Читать", "БАДы: не отмечено 1", "Сон не отмечен"))
    assert "Цинк" not in text and card()[:3] == b"\xff\xd8\xff"  # no names of supplements on a locked screen
    actions = [b[1] for b in buttons]
    assert "cb:td:d:w" in actions and "cb:td:d:s" in actions and "cb:td:d:z" in actions
    assert due(client, tg_id, 14, 2) == []  # once
    assert due(client, tg_id, 17, 35) == []  # no separate water, workout or protein messages any more

    # a tap does the thing and the list comes back without it

    monkeypatch.setattr(todo.clock, "now", lambda: __import__("datetime").datetime.now().astimezone().replace(hour=14, minute=5))

    async def quiet(*a, **k):
        return False
    monkeypatch.setattr(daycard, "refresh", quiet)

    def tap(data):
        client.portal.call(todo.tick, FakeCall(tg_id, data, log))
        return log[-1][0]
    assert "БАДы" not in tap("td:d:s")
    habit = client.get("/api/habits", headers=h).json()[0]["id"]
    assert "Привычки" not in tap(f"td:d:h{habit}") and client.get("/api/habits", headers=h).json()[0]["done"]
    tap("td:d:w")
    assert client.get("/api/water", headers=h).json()["ml"] == 250


def test_a_finished_day_is_silent(client, seeded):
    tg_id, h = someone(client)
    settled(client, tg_id)
    # Only daily reminders are under test: the independently scheduled Sunday recap is allowed.
    cfg = client.get("/api/reminders", headers=h).json()
    client.put("/api/reminders", headers=h, json={**cfg, "meals": False, "workout": False, "checkin": False, "weekly": False})
    for _ in range(3):
        client.post("/api/water", headers=h, json={"delta_ml": 1000})
    assert due(client, tg_id, 14) == [] and due(client, tg_id, 20) == []


def test_evening_list_says_the_streak_is_at_risk(client, seeded):
    from sqlalchemy import select

    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import User, WaterIntake

    tg_id, h = someone(client)
    settled(client, tg_id)

    async def yesterday():
        async with SessionLocal() as s:
            uid = await s.scalar(select(User.id).where(User.telegram_id == tg_id))
            s.add_all(WaterIntake(user_id=uid, day=clock.today() - timedelta(days=i), ml=500) for i in (1, 2))
            await s.commit()
    client.portal.call(yesterday)
    [(text, _, _)] = due(client, tg_id, 20)
    assert text.startswith("🔥 Серия 2 дня сгорит в полночь") and "завтрак, обед, ужин" in text


def test_supplement_reminder_at_its_own_time(client, seeded):
    from backend.bot import supplements

    tg_id, _ = someone(client)
    settled(client, tg_id)
    log: list = []
    call = FakeCall(tg_id, "sp:ok", log)
    call.message.reply_to_message = SimpleNamespace(text="бады: магний 400 мг в 16:20")
    client.portal.call(supplements.tap, call)
    [(text, card, buttons)] = due(client, tg_id, 16, 25)
    assert text == "💊 Время добавок. Не отмечено: 1." and card()[:3] == b"\xff\xd8\xff"
    [(label, action)] = buttons
    assert "Магний" in label
    client.portal.call(supplements.reminder_tap, FakeCall(tg_id, action[3:], log))
    assert "приняты" in supplements.view(client.portal.call(_today, tg_id))[0]
    assert not any("добавок" in t for t, _, _ in due(client, tg_id, 16, 40))


async def _today(tg_id):
    from sqlalchemy import select

    from backend.bot import supplements
    from backend.database.db import SessionLocal
    from backend.database.models import User

    async with SessionLocal() as s:
        return await supplements.today(s, await s.scalar(select(User.id).where(User.telegram_id == tg_id)))


def test_posters_draw_extremes():
    from datetime import date

    from backend.bot import posters as p

    d = date(2026, 12, 1)
    empty = [{"date": str(d + timedelta(days=i)), "kcal": 0, "goal": None} for i in range(7)]
    month = [{"date": str(d + timedelta(days=i)), "kcal": 9000 * (i % 3), "goal": 1900} for i in range(31)]
    tiles = [("drop", "10,75 л", "из 4 л")] * 6
    for jpg in (p.today("С возвращением", "начнём с сегодня", 0, 0, [("Белки", 0, 0)] * 3, tiles, "26 декабря"),
                p.today("Осталось", "12 874 ккал", 12874, 2114, [("Углеводы", 1200, 173)] * 3, tiles, "26 декабря"),
                p.todo("Осталось", "на сегодня", [("dumbbell", "Очень длинная привычка на сорок символов", "Очень длинное название дня", .5)] * 9),
                p.period("Итоги", "недели", empty, tiles), p.period("Итоги", "месяца", month, tiles, "1.12 – 31.12"),
                p.sleep([(d + timedelta(days=i), None) for i in range(7)]), p.sleep([(d + timedelta(days=i), 4) for i in range(7)]),
                p.supplements([("Перед сном", 0, 1)]), p.streak(1365, [True] * 7, 1365, True), p.done()):
        assert jpg[:3] == b"\xff\xd8\xff" and len(jpg) < 300_000


def test_sleep_lives_under_today(client, seeded):
    from backend.bot import chat, todo

    assert not any("Сон" in b.text for row in chat.KEYBOARD.keyboard for b in row)
    assert "😴 Сон" in chat.labels(chat.BTN_SLEEP)  # a keyboard sent earlier still works
    tg_id, _ = someone(client)
    log: list = []
    client.portal.call(chat.today_cmd, FakeMsg(tg_id, "/today", log))
    sleep = next(b for b in buttons_of(log[-1][1]) if "Сон" in b.text)
    client.portal.call(todo.tick, FakeCall(tg_id, sleep.callback_data, log))
    assert "Сколько спал сегодня" in log[-1][0]
