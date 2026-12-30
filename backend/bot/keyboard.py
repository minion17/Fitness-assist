"""The quick-action buttons under the message box stay there.

Telegram ties them to the message that brought them: delete it, clear the chat, or let it slide far up the history, and the
buttons are gone. So the bot brings them again every few hours of use, and takes away the previous such message."""
import logging
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from backend.bot import chat
from backend.database.db import SessionLocal
from backend.database.models import ChatKeyboard

log = logging.getLogger("bot.keyboard")
EVERY = timedelta(hours=3)
TEXT = "Быстрые кнопки — внизу 👇"


async def bring(bot, chat_id: int, text: str = TEXT, force: bool = False) -> bool:
    """Send the buttons unless they came lately (`force`: anyway). The message is never tidied away: the buttons would go with it."""
    async with SessionLocal() as s:
        await s.execute(insert(ChatKeyboard).values(chat_id=chat_id, message_id=0, sent_at=func.now() - 2 * EVERY).on_conflict_do_nothing())
        row, stale = (await s.execute(select(ChatKeyboard, ChatKeyboard.sent_at < func.now() - EVERY)
                                      .where(ChatKeyboard.chat_id == chat_id).with_for_update())).one()  # two quick messages: one keyboard
        if not stale and not force:
            return False
        old = row.message_id
        sent = await bot.send_message(chat_id, text, reply_markup=chat.KEYBOARD, disable_notification=True)
        row.message_id, row.sent_at = sent.message_id, func.now()
        await s.commit()
    if old:
        try:
            await bot.delete_message(chat_id, old)  # after the new one is there
        except Exception as e:
            log.debug("old keyboard message %s/%s not deleted: %s", chat_id, old, e)  # already gone, or older than 48 hours
    return True


async def middleware(handler, message, data):
    """After any private message is answered: the answer comes first and never waits or fails because of the buttons."""
    result = await handler(message, data)
    if (message.chat.type == "private" and not getattr(message, "successful_payment", None)
            and not getattr(message, "refunded_payment", None) and
            (getattr(message, "text", None) or "").split(" ", 1)[0].split("@", 1)[0].lower() != "/paysupport"):
        try:
            await bring(message.bot, message.chat.id)
        except Exception:
            log.warning("keyboard not refreshed for %s", message.chat.id, exc_info=True)
    return result
