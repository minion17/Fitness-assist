"""No data from the chat before the consent: once the documents are published (backend/api/legal.py), the bot asks for it before it
answers. The account's own commands stay open: a person can always start, ask for help or delete everything."""
from aiogram import F, Router
from aiogram.types import CallbackQuery, InlineKeyboardButton, Message
from sqlalchemy import select

from backend.api import legal
from backend.bot.chat import edit, kb
from backend.core import clock
from backend.core.config import settings
from backend.database.db import SessionLocal
from backend.database.models import ConsentEvent, Profile, User

router = Router()
OPEN = ("/start", "/help", "/delete", "/welcome", "/paysupport")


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
            "а не медицинские назначения, пользоваться им можно с 14 лет.", "Принимаю соглашение", f"cg:terms:{legal.version()}")


def data_step() -> tuple[str, str, str]:
    """On its own, not in one tap with the agreement: since 01.09.2025 the consent has to be a separate document (152-ФЗ ст. 9 ч. 1)."""
    return ("2 из 2. Я храню анкету, дневник питания, воду, тренировки, сон и замеры, чтобы считать норму и напоминать о важном. Данные не продаю, "
            f"удалить всё можно командой /delete.\n\nПодробно: {link('consent', 'согласие на обработку персональных данных')} и {link('privacy', 'политика')}. "
            "Данные о здоровье и сервис ИИ сюда не входят, про них спрошу отдельно.", "Согласен на обработку данных", f"cg:ok:{legal.version()}")


async def ask(bot, chat_id: int) -> None:
    text, label, data = terms_step()
    await bot.send_message(chat_id, text, parse_mode="HTML", disable_web_page_preview=True, reply_markup=kb([InlineKeyboardButton(text=label, callback_data=data)]))


async def gate(handler, event, data):
    """An outer middleware for messages and button taps."""
    tap = isinstance(event, CallbackQuery)
    message = event.message if tap else event
    command = ((event.text or "").split() or [""])[0].split("@", 1)[0] if not tap else ""
    own = (event.data or "").startswith(("cg:", "del:", "tour")) if tap else command in OPEN
    receipt = isinstance(event, Message) and (event.successful_payment is not None or event.refunded_payment is not None)
    if receipt or own or not event.from_user or not message or message.chat.type != "private" or not await missing(event.from_user.id):
        return await handler(event, data)
    if tap:
        await event.answer()
    await ask(event.bot, message.chat.id)


async def show_step(call: CallbackQuery, step: tuple[str, str, str]) -> None:
    text, label, data = step
    await call.message.edit_text(text, parse_mode="HTML", disable_web_page_preview=True,
                                 reply_markup=kb([InlineKeyboardButton(text=label, callback_data=data)]))


def own_private_chat(call: CallbackQuery) -> bool:
    return bool(call.message and call.message.chat.type == "private" and call.message.chat.id == call.from_user.id)


@router.callback_query(F.data.startswith("cg:terms"))
async def accept_terms(call: CallbackQuery) -> None:
    from backend.api.deps import get_or_create_user
    from backend.bot import chat

    if not own_private_chat(call) or not legal.ready():
        await call.answer("Открой актуальные документы в личном чате")
        return
    if call.data != terms_step()[2]:
        await call.answer("Документы обновились")
        await show_step(call, terms_step())
        return
    async with SessionLocal() as s:
        user = await get_or_create_user(chat.tgd(call.from_user), s)
        legal.note(s, user, "terms", True, legal.version())
        await s.commit()
    await call.answer()
    await show_step(call, data_step())


@router.callback_query(F.data.startswith("cg:ok"))
async def agree(call: CallbackQuery) -> None:
    from backend.bot import chat

    if not own_private_chat(call) or not legal.ready():
        await call.answer("Открой актуальные документы в личном чате")
        return
    if call.data != data_step()[2]:
        await call.answer("Документы обновились")
        await show_step(call, terms_step())
        return
    async with SessionLocal() as s:
        user = await s.scalar(select(User).where(User.telegram_id == call.from_user.id).with_for_update())
        terms = await s.scalar(select(ConsentEvent).where(
            ConsentEvent.user_id == user.id, ConsentEvent.kind == "terms",
            ConsentEvent.version == legal.version()).order_by(ConsentEvent.id.desc()).limit(1)) if user else None
        if not terms or not terms.granted:
            await call.answer("Сначала прими соглашение")
            await show_step(call, terms_step())
            return
        if not legal.agreed(user):
            legal.note(s, user, "main", True, legal.version())
            if user.ai_consent_at is not None:
                legal.note(s, user, "ai", False)
                user.ai_consent_at = None
            user.consent_at, user.consent_version = clock.now(), legal.version()
            await s.commit()
        profile = await s.get(Profile, user.id)
    await call.answer("Спасибо, записал")
    await edit(call, "Спасибо, согласие записал. " + ("Можно продолжать: повтори, что хотел." if profile else
               "Теперь короткая анкета, две минуты. Если пришёл по приглашению, открой его ещё раз."),
               None if profile else kb([chat.app_button("Заполнить анкету")]))
