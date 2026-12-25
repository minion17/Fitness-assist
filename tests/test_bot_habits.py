"""Habits from the chat, and the quick-action buttons that must not vanish."""
import random
from types import SimpleNamespace

from tests.conftest import make_init_data
from tests.test_backend import USER, FakeCall, FakeMsg, buttons_of


def test_habits_are_ticked_in_the_chat(client, seeded):
    from backend.bot import chat, habits

    tg_id = random.randint(3 * 10**9, 4 * 10**9)
    h = {"Authorization": f"tma {make_init_data({**USER, 'id': tg_id})}"}
    log: list = []

    def say(text):
        client.portal.call(chat.any_text, FakeMsg(tg_id, text, log))
        return log[-1]

    def done():
        return {x["title"] for x in client.get("/api/habits", headers=h).json() if x["done"]}

    client.portal.call(habits.habits_cmd, FakeMsg(tg_id, "/habits", log))
    assert "Привычек пока нет" in log[-1][0]
    assert "Добавил" in say("новая привычка читать 10 минут")[0]
    assert "уже есть" in say("Новая привычка: Читать 10 минут")[0]
    for title, emoji in (("Витамины", "💊"), ("Сон 8 часов", "😴"), ("Йога и растяжка", "🧘")):
        client.post("/api/habits", headers=h, json={"title": title, "emoji": emoji})

    text, markup = say("привычки")
    ticks = [b for b in buttons_of(markup) if b.callback_data]
    assert "0 из 4" in text and [b.text for b in ticks][:2] == ["▫️ Читать 10 минут", "▫️ 💊 Витамины"]
    for _ in range(2):  # a double tap stays ticked
        client.portal.call(habits.habit_tap, FakeCall(tg_id, ticks[1].callback_data, log))
        assert done() == {"Витамины"}
    off = next(b for b in buttons_of(log[-1][1]) if "Витамины" in b.text)
    assert off.text.startswith("✅")
    client.portal.call(habits.habit_tap, FakeCall(tg_id, off.callback_data, log))
    assert done() == set()

    assert say("Отметь витамины и сон")[0].startswith("Отметил: Витамины, Сон 8 часов.")
    say("йога и растяжка")
    say("отметь читать")
    assert done() == {"Витамины", "Сон 8 часов", "Йога и растяжка", "Читать 10 минут"} and "Все привычки" in log[-1][0]

    stranger = FakeCall(tg_id + 1, ticks[1].callback_data[:-1] + "0", log)  # someone else's id in a forged button
    client.portal.call(habits.habit_tap, stranger)
    assert "Витамины" in done()


def test_food_is_not_taken_for_a_habit():
    from backend.bot.habits import named

    mine = [{"title": t} for t in ("Витамины", "Витамин D", "Выпить 2 л воды")]
    assert named("омлет и кофе", mine) is None and named("сделал омлет", mine) is None and named("витамины 20 г", mine) is None
    assert named("отметь витамин д и омлет", mine) is None
    assert named("отметь витамины", [{"title": "Витамины утром"}, {"title": "Витамины вечером"}]) is None  # two fit: no guess
    assert [h["title"] for h in named("Готово: выпить воды", mine)] == ["Выпить 2 л воды"]


def test_quick_buttons_come_back(client):
    from sqlalchemy import func, update

    from backend.bot import keyboard
    from backend.database.db import SessionLocal
    from backend.database.models import ChatKeyboard

    chat_id = random.randint(3 * 10**9, 4 * 10**9)
    sent, gone = [], []

    class Bot:
        async def send_message(self, chat, text, reply_markup=None, **kw):
            sent.append(reply_markup)
            return SimpleNamespace(message_id=100 + len(sent))

        async def delete_message(self, chat, message_id):
            gone.append(message_id)

    async def age():
        async with SessionLocal() as s:
            await s.execute(update(ChatKeyboard).where(ChatKeyboard.chat_id == chat_id).values(sent_at=func.now() - keyboard.EVERY * 2))
            await s.commit()

    async def answer(message, data):
        return "ok"

    def message(kind="private"):
        return client.portal.call(keyboard.middleware, answer, SimpleNamespace(bot=Bot(), chat=SimpleNamespace(id=chat_id, type=kind)), {})

    assert message("group") == "ok" and not sent
    message(), message()
    assert len(sent) == 1 and any(b.text == "✅ Привычки" for row in sent[0].keyboard for b in row)
    client.portal.call(age)
    message()
    assert len(sent) == 2 and gone == [101]  # the old one goes only after the new one is there
    client.portal.call(lambda: keyboard.bring(Bot(), chat_id, force=True))
    assert len(sent) == 3
