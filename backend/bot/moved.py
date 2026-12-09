"""The old bot after the move to a new username: Telegram can't rename a bot, so the old one (OLD_BOT_TOKEN in .env)
answers anything with "we moved" and a button to the new one, and tells every known user once. Data stays: it is keyed
by the person's Telegram id, not by the bot."""
import asyncio
import logging
import re

from aiogram import Bot, Dispatcher
from aiogram.exceptions import TelegramForbiddenError
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, MenuButtonDefault, Message
from sqlalchemy import select

from backend.database.db import SessionLocal
from backend.database.models import User

log = logging.getLogger("bot.moved")


def text(new: str) -> str:
    return (f"Мы переехали: теперь Nextly — это @{new} 🚀\n\n"
            "Все твои данные, прогресс и серия уже там. Нажми «Старт» у нового бота один раз — и напоминания снова будут приходить.")


def keyboard(new: str, start: str = "") -> InlineKeyboardMarkup:
    url = f"https://t.me/{new}" + (f"?start={start}" if start else "")
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=f"Перейти в @{new}", url=url, style="primary")]])


async def answer(message: Message, new: str) -> None:
    """Private chats: anything. Groups: only commands, so the old bot doesn't answer every message there."""
    words = (message.text or "").split()
    if getattr(message.chat, "type", "private") != "private" and not (words and words[0].startswith("/")):
        return
    # an old invite (t.me/<old>?start=f…, c…, g…) keeps its code: the friend, coach or group still works in the new bot
    start = words[1] if len(words) > 1 and words[0].split("@")[0] == "/start" and re.fullmatch(r"[\w-]{1,64}", words[1]) else ""
    await message.answer(text(new), reply_markup=keyboard(new, start))


async def tell_everyone(bot: Bot, new: str) -> None:
    from backend.bot.main import first_time

    async with SessionLocal() as s:
        users = (await s.execute(select(User.id, User.telegram_id))).all()
    for user_id, tg_id in users:
        if tg_id <= 0 or not await first_time(user_id, "moved"):  # dev accounts; or already told
            continue
        try:
            await bot.send_message(tg_id, text(new), reply_markup=keyboard(new))
        except TelegramForbiddenError:
            pass  # they had blocked the old bot
        except Exception:
            log.warning("move notice to %s failed", tg_id, exc_info=True)
        await asyncio.sleep(0.05)  # far below Telegram's 30 msg/s


async def run(token: str, new: str, session=None) -> None:
    """Never stops the main bot: any failure here is logged and the new bot works on."""
    try:
        bot = Bot(token, session=session)
        if (await bot.get_me()).username.lower() == new.lower():
            log.error("OLD_BOT_TOKEN — это токен нового бота; переезд не запущен")
            return
        await bot.set_chat_menu_button(menu_button=MenuButtonDefault())  # the old Mini App button would open a dead app
        await bot.delete_my_commands()
        await bot.set_my_short_description(f"Мы переехали в @{new}")
        await bot.set_my_description(f"Nextly переехал в @{new}. Все данные уже там — просто нажми «Старт» у нового бота.")
        dp = Dispatcher()
        dp.message.register(lambda m: answer(m, new))
        dp.callback_query.register(lambda c: _old_button(c, new))
        notice = asyncio.create_task(tell_everyone(bot, new))
        await dp.start_polling(bot, handle_signals=False)
        notice.cancel()
    except Exception:
        log.exception("old bot redirect failed")


async def _old_button(call: CallbackQuery, new: str) -> None:
    await call.answer()
    if call.message:
        await call.message.answer(text(new), reply_markup=keyboard(new))
