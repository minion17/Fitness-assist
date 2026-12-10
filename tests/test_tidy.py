"""The bot's chat cleanup: what is due goes, what is not stays, and a user who switched it off keeps everything."""
import random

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
