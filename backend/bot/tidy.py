"""A tidy chat: the bot removes its own short-lived messages (reminders, "+250 мл", ideas) and the user's «гречка 50 г» once the
card is in the diary. Switchable in the profile (reminder_settings.tidy). Telegram lets a bot delete private-chat messages,
the user's included, for 48 hours after sending, so everything is scheduled well inside that."""
import asyncio
import logging
from datetime import timedelta

from sqlalchemy import delete, func, select, tuple_
from sqlalchemy.dialects.postgresql import insert

from backend.core import alerts
from backend.database.db import SessionLocal
from backend.database.models import ChatCleanup, ReminderSettings, User

log = logging.getLogger("tidy")
SOON = 10  # s: the user's own message, once its card is shown
HOURS = 3 * 3600  # a reminder or a reply is stale after this
DAY = 24 * 3600  # a meal card: the diary lives in the app


async def later(chat_id: int, message_id: int, after: int = HOURS) -> None:
    """Delete this message `after` seconds from now (unless the user turned tidying off)."""
    async with SessionLocal() as s:
        at = func.now() + timedelta(seconds=after)
        await s.execute(insert(ChatCleanup).values(chat_id=chat_id, message_id=message_id, delete_at=at)
                        .on_conflict_do_update(index_elements=["chat_id", "message_id"], set_={"delete_at": at}))
        await s.commit()


async def sweep(bot) -> int:
    """Delete what is due; returns how many messages were taken off the list."""
    async with SessionLocal() as s:
        rows = (await s.execute(
            select(ChatCleanup.chat_id, ChatCleanup.message_id, func.coalesce(ReminderSettings.tidy, True))
            .outerjoin(User, User.telegram_id == ChatCleanup.chat_id).outerjoin(ReminderSettings, ReminderSettings.user_id == User.id)
            .where(ChatCleanup.delete_at <= func.now()).limit(200))).all()
        for chat_id, message_id, on in rows:
            if on:
                try:
                    await bot.delete_message(chat_id, message_id)
                except Exception as e:  # already gone, older than 48 hours, or the chat is closed: nothing left to do
                    log.debug("not deleted %s/%s: %s", chat_id, message_id, e)
                await asyncio.sleep(0.05)  # far below Telegram's 30 requests a second
        if rows:
            await s.execute(delete(ChatCleanup).where(tuple_(ChatCleanup.chat_id, ChatCleanup.message_id).in_([(c, m) for c, m, _ in rows])))
            await s.commit()
        return len(rows)


async def forever(bot) -> None:
    while True:
        try:
            while await sweep(bot) == 200:  # a backlog: keep going
                pass
        except Exception as e:
            log.exception("tidy loop failed")
            await alerts.report("бот: чистка чата", alerts.describe(e))
        await asyncio.sleep(10)
