"""No data from the chat before the consent: once the documents are published (backend/api/legal.py), the bot asks for it before it
answers. The account's own commands stay open: a person can always start, ask for help or delete everything."""
from aiogram import F, Router
from aiogram.types import CallbackQuery, InlineKeyboardButton
from sqlalchemy import select

from backend.api import legal
from backend.bot.chat import edit, kb
from backend.core import clock
from backend.core.config import settings
from backend.database.db import SessionLocal
from backend.database.models import User

router = Router()
OPEN = ("/start", "/help", "/delete", "/welcome")


async def missing(telegram_id: int) -> bool:
    if not legal.ready():
        return False
    async with SessionLocal() as s:
        user = await s.scalar(select(User).where(User.telegram_id == telegram_id))
    return user is None or not legal.agreed(user)


def link(name: str, words: str) -> str:
    return f'<a href="{settings.webapp_url.split("?")[0].rstrip("/")}/legal/{name}">{words}</a>'


def terms_step() -> tuple[str, str, str]:
    return (f"Прежде чем продолжить, два коротких шага.\n\n1 из 2. Прочитай {link('terms', 'пользовательское соглашение')}: Nextly даёт ориентиры, "
            "а не медицинские назначения, пользоваться им можно с 14 лет.", "Принимаю соглашение", "cg:terms")


def data_step() -> tuple[str, str, str]:
    """On its own, not in one tap with the agreement: since 01.09.2025 the consent has to be a separate document (152-ФЗ ст. 9 ч. 1)."""
    return ("2 из 2. Я храню анкету, дневник питания, воду, тренировки, сон и замеры, чтобы считать норму и напоминать о важном. Данные не продаю, "
            f"удалить всё можно командой /delete.\n\nПодробно: {link('consent', 'согласие на обработку персональных данных')} и {link('privacy', 'политика')}. "
            "Данные о здоровье и сервис ИИ сюда не входят, про них спрошу отдельно.", "Согласен на обработку данных", "cg:ok")


async def ask(bot, chat_id: int) -> None:
    text, label, data = terms_step()
    await bot.send_message(chat_id, text, parse_mode="HTML", disable_web_page_preview=True, reply_markup=kb([InlineKeyboardButton(text=label, callback_data=data)]))


async def gate(handler, event, data):
    """An outer middleware for messages and button taps."""
    tap = isinstance(event, CallbackQuery)
    message = event.message if tap else event
    own = (event.data or "").startswith(("cg:", "del:", "tour")) if tap else (event.text or "").startswith(OPEN)
    if own or not event.from_user or not message or message.chat.type != "private" or not await missing(event.from_user.id):
        return await handler(event, data)
    if tap:
        await event.answer()
    await ask(event.bot, message.chat.id)


@router.callback_query(F.data == "cg:terms")
async def accept_terms(call: CallbackQuery) -> None:
    from backend.bot import chat

    async with SessionLocal() as s:
        user, _ = await chat.me(s, call.from_user)
        legal.note(s, user, "terms", True)
        await s.commit()
    await call.answer()
    text, label, data = data_step()
    await call.message.edit_text(text, parse_mode="HTML", disable_web_page_preview=True, reply_markup=kb([InlineKeyboardButton(text=label, callback_data=data)]))


@router.callback_query(F.data == "cg:ok")
async def agree(call: CallbackQuery) -> None:
    from backend.bot import chat

    async with SessionLocal() as s:
        user, profile = await chat.me(s, call.from_user)
        if not legal.agreed(user):
            legal.note(s, user, "main", True)
            user.consent_at, user.consent_version = clock.now(), legal.VERSION
            await s.commit()
    await call.answer("Спасибо, записал")
    await edit(call, "Спасибо, согласие записал. " + ("Можно продолжать: повтори, что хотел." if profile else "Теперь короткая анкета, две минуты."),
               None if profile else kb([chat.app_button("Заполнить анкету")]))


