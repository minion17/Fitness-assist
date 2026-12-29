"""The bot's chat cleanup: what is due goes, what is not stays, and a user who switched it off keeps everything."""
import random
from types import SimpleNamespace

from aiogram.exceptions import TelegramNetworkError
from aiogram.methods import DeleteMessage, SendMessage, SendPhoto
from aiogram.types import KeyboardButton, ReplyKeyboardMarkup
from sqlalchemy import func, select
from conftest import USER, make_init_data

from backend.bot import tidy
from backend.database.db import SessionLocal
from backend.database.models import ChatCleanup


class Bot:
    def __init__(self):
        self.deleted = []

    async def delete_message(self, chat_id, message_id):
        if message_id == 13:
            raise RuntimeError("message can't be deleted")  # older than 48 hours: must not stop the rest
        self.deleted.append((chat_id, message_id))


def test_sweep_deletes_what_is_due(client):
    chat = random.randint(5 * 10**9, 6 * 10**9)
    bot = Bot()

    async def run():
        for mid, after in ((11, -5), (12, 3600), (13, -5)):
            await tidy.later(chat, mid, after)
        await tidy.sweep(bot)
        async with SessionLocal() as s:
            return sorted((await s.scalars(select(ChatCleanup.message_id).where(ChatCleanup.chat_id == chat))).all())

    assert client.portal.call(run) == [12]  # the future one is still scheduled; the failing one is dropped, not retried forever
    assert (chat, 11) in bot.deleted and (chat, 12) not in bot.deleted


def test_switched_off_keeps_the_messages(client):
    tg = random.randint(3 * 10**9, 4 * 10**9)
    h = {"Authorization": f"tma {make_init_data({**USER, 'id': tg})}"}
    cfg = client.get("/api/reminders", headers=h).json()
    assert cfg["tidy"] is True  # on by default
    assert client.put("/api/reminders", headers=h, json={**cfg, "tidy": False}).json()["tidy"] is False
    bot = Bot()

    async def run():
        await tidy.later(tg, 21, -5)
        await tidy.sweep(bot)
        async with SessionLocal() as s:
            return await s.scalar(select(func.count()).select_from(ChatCleanup).where(ChatCleanup.chat_id == tg))

    assert client.portal.call(run) == 0 and not [d for d in bot.deleted if d[0] == tg]  # taken off the list, nothing deleted (other chats' due messages may go in the same sweep)


async def listed(chat):
    async with SessionLocal() as s:
        return dict((await s.execute(select(ChatCleanup.message_id, ChatCleanup.delete_at).where(ChatCleanup.chat_id == chat))).all())


def test_no_connection_keeps_the_message_on_the_list(client):
    chat = random.randint(5 * 10**9, 6 * 10**9)

    class Offline(Bot):
        async def delete_message(self, chat_id, message_id):
            raise TelegramNetworkError(method=DeleteMessage(chat_id=chat_id, message_id=message_id), message="timeout")

    async def run():
        await tidy.later(chat, 31, -5)
        await tidy.later(chat, 32, -3 * tidy.DAY)  # Telegram no longer lets it go: not tried, not kept forever
        assert await tidy.sweep(Offline()) >= 1
        assert set(await listed(chat)) == {31}
        bot = Bot()
        await tidy.sweep(bot)
        assert (chat, 31) in bot.deleted and not await listed(chat)

    client.portal.call(run)


def test_every_private_answer_goes_later_except_what_must_stay(client):
    chat, ids = random.randint(5 * 10**9, 6 * 10**9), iter(range(100, 200))

    async def telegram(bot, method):
        return SimpleNamespace(message_id=next(ids))

    send = lambda method: tidy.Answers()(telegram, None, method)  # noqa: E731
    msg = lambda n, text, kind="private", origin=None: SimpleNamespace(  # noqa: E731
        chat=SimpleNamespace(id=chat, type=kind), message_id=n, text=text, forward_origin=origin)

    async def answer(event, data):
        await send(SendPhoto(chat_id=chat, photo="today"))                                   # a poster
        await send(SendMessage(chat_id=chat, text="buttons", reply_markup=ReplyKeyboardMarkup(keyboard=[[KeyboardButton(text="x")]])))
        await send(SendMessage(chat_id=chat + 1, text="to someone else"))
        with tidy.keep():
            await send(SendPhoto(chat_id=chat, photo="pinned card"))

    async def soon(event, data):
        await tidy.later(chat, event.message_id, tidy.SOON)

    async def run():
        await tidy.middleware(answer, msg(1, "/today"), {})
        assert set(await listed(chat)) == {1, 100}
        await tidy.middleware(answer, SimpleNamespace(message=msg(2, "card")), {})           # a button: the answer goes, its message is not touched
        assert set(await listed(chat)) == {1, 100, 104}
        await tidy.middleware(soon, msg(3, "+250 мл"), {})
        rows = await listed(chat)
        assert rows[3] < rows[1]                                                             # the handler's own time wins
        for event in (msg(4, "/start"), msg(5, "привет", "group"), msg(6, None)):            # a photo or voice has no text
            before = set(await listed(chat))
            await tidy.middleware(soon if event.text is None else answer, event, {})
            assert set(await listed(chat)) - before <= {6}
        await send(SendMessage(chat_id=chat, text="weekly summary"))                         # not an answer: stays
        assert set(await listed(chat)) == {1, 3, 6, 100, 104}

    client.portal.call(run)
