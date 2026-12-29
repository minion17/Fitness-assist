"""A tidy chat: whatever the bot answers in a private chat goes a few hours later, and so does the text it answered (Answers and
middleware below, no handler has to ask for it); handlers call later() only for another time, and for reminders. What stays: /start,
the pinned day card, the message holding the quick buttons, the user's photos and voice. Switchable in the profile (reminder_settings.tidy). Telegram lets a bot delete private-chat messages,
the user's included, for 48 hours after sending, so everything is scheduled well inside that."""
import asyncio
import contextlib
import logging
from contextvars import ContextVar
from datetime import timedelta

from aiogram.client.session.middlewares.base import BaseRequestMiddleware
from aiogram.exceptions import TelegramNetworkError, TelegramRetryAfter, TelegramServerError
from aiogram.methods import SendMessage, SendPhoto, SendSticker
from aiogram.types import ReplyKeyboardMarkup
from sqlalchemy import delete, func, select, tuple_
from sqlalchemy.dialects.postgresql import insert

from backend.core import alerts
from backend.database.db import SessionLocal
from backend.database.models import ChatCleanup, ReminderSettings, User

log = logging.getLogger("tidy")
SOON = 10  # s: the user's own message, once its card is shown
HOURS = 3 * 3600  # a reminder or a reply is stale after this
DAY = 24 * 3600  # a meal card: the diary lives in the app


_answering: ContextVar[int | None] = ContextVar("answering", default=None)  # the private chat being answered right now


async def later(chat_id: int, message_id: int, after: int = HOURS, replace: bool = True) -> None:
    """Delete this message `after` seconds from now (unless the user turned tidying off). replace=False keeps a time already set."""
    async with SessionLocal() as s:
        at = func.now() + timedelta(seconds=after)
        row = insert(ChatCleanup).values(chat_id=chat_id, message_id=message_id, delete_at=at)
        await s.execute(row.on_conflict_do_update(index_elements=["chat_id", "message_id"], set_={"delete_at": at}) if replace else row.on_conflict_do_nothing())
        await s.commit()


async def middleware(handler, event, data):
    """Around every private message and button press: see the top of the file."""
    message = getattr(event, "message", event)  # a button press carries the message it is under
    text = getattr(event, "text", None) or ""
    if not message or message.chat.type != "private" or text.startswith("/start"):
        return await handler(event, data)
    token = _answering.set(message.chat.id)
    try:
        return await handler(event, data)
    finally:
        _answering.reset(token)
        if text and not event.forward_origin:
            with contextlib.suppress(Exception):
                await later(message.chat.id, event.message_id, replace=False)


@contextlib.contextmanager
def keep():
    """What is sent inside stays in the chat."""
    token = _answering.set(None)
    try:
        yield
    finally:
        _answering.reset(token)


class Answers(BaseRequestMiddleware):
    async def __call__(self, make_request, bot, method):
        sent = await make_request(bot, method)
        if isinstance(method, (SendMessage, SendPhoto, SendSticker)) and method.chat_id == _answering.get() \
                and not isinstance(method.reply_markup, ReplyKeyboardMarkup):  # the quick buttons go away with their message
            try:
                await later(method.chat_id, sent.message_id, replace=False)
            except Exception:
                log.warning("answer not scheduled for tidying", exc_info=True)  # the answer itself has arrived
        return sent


async def sweep(bot) -> int:
    """Delete what is due; returns how many messages were taken off the list."""
    async with SessionLocal() as s:
        rows = (await s.execute(
            select(ChatCleanup.chat_id, ChatCleanup.message_id, func.coalesce(ReminderSettings.tidy, True),
                   ChatCleanup.delete_at < func.now() - timedelta(days=2))
            .outerjoin(User, User.telegram_id == ChatCleanup.chat_id).outerjoin(ReminderSettings, ReminderSettings.user_id == User.id)
            .where(ChatCleanup.delete_at <= func.now()).order_by(ChatCleanup.delete_at).limit(200))).all()
        done = []
        for chat_id, message_id, on, too_late in rows:
            if on and not too_late:
                try:
                    await bot.delete_message(chat_id, message_id)
                except (TelegramNetworkError, TelegramRetryAfter, TelegramServerError) as e:
                    log.info("tidying waits for Telegram: %s", e)  # the message is still there: it stays on the list
                    break
                except Exception as e:  # already gone, older than 48 hours, or the chat is closed: nothing left to do
                    log.debug("not deleted %s/%s: %s", chat_id, message_id, e)
                await asyncio.sleep(0.05)  # far below Telegram's 30 requests a second
            done.append((chat_id, message_id))
        if done:
            await s.execute(delete(ChatCleanup).where(tuple_(ChatCleanup.chat_id, ChatCleanup.message_id).in_(done)))
            await s.commit()
        return len(done)


async def forever(bot) -> None:
    while True:
        try:
            while await sweep(bot) == 200:  # a backlog: keep going
                pass
        except Exception as e:
            log.exception("tidy loop failed")
            await alerts.report("бот: чистка чата", alerts.describe(e))
        await asyncio.sleep(10)
