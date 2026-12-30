import asyncio
import html
import logging
import time
import unicodedata

from aiogram import Bot, Dispatcher, F, Router
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.exceptions import TelegramNetworkError, TelegramServerError
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import (
    CallbackQuery,
    ErrorEvent,
    BufferedInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    Message,
    BotCommand,
    WebAppInfo,
)

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from backend.api.account import delete_account
from backend.api.habits import tick_from_bot
from backend.api.social import USERNAME_FILE, befriend, name
from backend.bot import admin, cards, chat, consent, daycard, groups, habits, icons, keyboard as quick_keyboard, moved, outbox, posters, profile, progress, reminders, sleep, stickers, supplements, tidy, todo
from backend.core import alerts, sealed, speech
from backend.database.db import SessionLocal, engine
from backend.database.models import ReminderSent, User
from backend.core.config import Settings, settings

log = logging.getLogger("bot")
router = Router()
router.message.filter(F.chat.type == "private")  # group chats: backend.bot.groups

WELCOME = (  # the card above already says what the bot does: the caption only greets and leads to the form
    "Привет, {name}! 👋 Анкета займёт пару минут — рассчитаем КБЖУ и подскажем, с чего начать тренировки."
)
UNFINISHED = "Привет, {name}! 👋\n\nАнкета не закончена. Две минуты, и будут готовы твои ориентиры по питанию и тренировкам."
COMMANDS = [("today", "Сегодня: калории, вода, тренировка"), ("eat", "Что поесть сейчас"), ("workout", "Тренировка на сегодня"),
            ("progress", "Прогресс за неделю и месяц"), ("streak", "Серия дней"),
            ("habits", "Отметить привычки"), ("sleep", "Сон: записать и посмотреть неделю"), ("vitamins", "БАДы: список и отметки"), ("water", "+250 мл воды"), ("fast", "Интервальное голодание"), ("month", "Челлендж месяца"), ("group", "Рейтинг в чате друзей"), ("weight", "Записать вес"), ("faq", "Частые вопросы"), ("stickers", "Стикеры с Нексом"), ("help", "Что я умею"), ("paysupport", "Поддержка оплаты")]


def clean_name(first_name: str | None) -> str:
    """"Егор" for the greeting, HTML-escaped; "друг" when the name is empty or made only of invisible characters."""
    name = "".join(ch for ch in (first_name or "") if unicodedata.category(ch)[0] not in "CZ" or ch == " ").strip()
    return html.escape(name) if name else "друг"


async def first_time(user_id: int, key: str) -> bool:
    """True once per (user, key): a one-off message is recorded before it is sent."""
    async with SessionLocal() as s:
        fresh = await s.scalar(insert(ReminderSent).values(user_id=user_id, key=key).on_conflict_do_nothing().returning(ReminderSent.key))
        await s.commit()
        return fresh is not None


def current_webapp_url() -> str:
    # Re-read .env each time: the tunnel script rewrites WEBAPP_URL when the tunnel reconnects.
    return Settings().webapp_url


def open_app_keyboard(url: str, text: str = "Открыть приложение") -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=f"📱 {text}", web_app=WebAppInfo(url=url), style="primary")]])


@router.message(CommandStart())
async def start(message: Message, command: CommandObject | None = None) -> None:
    await welcome(message, command)


@router.message(Command("welcome"))
async def welcome_preview(message: Message) -> None:
    """The greeting a new user gets, for anyone who already has an account (the team, curious users):
    it only shows messages, changes and reveals nothing."""
    await welcome(message, None, as_new=True)


async def welcome(message: Message, command: CommandObject | None, as_new: bool = False) -> None:
    """New user: what the bot does and the questionnaire. Questionnaire not finished: a nudge to finish it.
    Has a plan: their actual day (calories, water, streak, today's workout)."""
    if message.from_user and await consent.missing(message.from_user.id):
        await consent.ask(message.bot, message.chat.id)
        return
    url = current_webapp_url()
    friend = None
    if message.from_user and command and command.args and command.args.startswith("f"):  # invite link t.me/<bot>?start=f<code>
        async with SessionLocal() as s:
            friend = await befriend(s, command.args[1:64], message.from_user.id, message.from_user.first_name)
    hello_name = clean_name(message.from_user.first_name)
    group = None
    async with SessionLocal() as s:  # the account exists from the first /start: the onboarding messages need it
        existed = await s.scalar(select(User.id).where(User.telegram_id == message.from_user.id))
        user, prof = await chat.me(s, message.from_user)
        if command and command.args and command.args.startswith("g"):  # "Открыть Nextly" in a group chat: t.me/<bot>?start=g<code>
            group = await join_by_code(s, command.args[1:13], user)
        if command and command.args and command.args.startswith("c"):  # a client's invite for their coach
            from backend.api.coach import accept
            from backend.bot.chat import app_button, kb

            client, said = await accept(s, command.args[1:17], user)
            await message.answer(said, reply_markup=kb([app_button("📋 Мои клиенты", "open=coach")]) if client else None)
            if prof:  # a coach who already uses Nextly needs no onboarding here
                return
        day = await chat.day_greeting(s, user, prof, hello_name) if prof and not as_new else None
    theme = user.theme
    if day:
        caption, card, workout_due = day
        keyboard = chat.kb([chat.app_button("💪 Начать тренировку", "open=workout") if workout_due else None],
                           [chat.app_button("Открыть Nextly")]) or open_app_keyboard(url, "Открыть Nextly")
        render = lambda: posters.today(**card)  # noqa: E731
    else:
        unfinished = existed and not prof and not as_new and not friend
        caption = (UNFINISHED if unfinished else WELCOME).format(name=hello_name)
        keyboard = open_app_keyboard(url, "Продолжить анкету →" if unfinished else "Начать — 2 минуты")
        keyboard.inline_keyboard.append([InlineKeyboardButton(text="Что ты умеешь?", callback_data="tour")])
        render = lambda: cards.welcome(theme)  # noqa: E731 - the brand colour, like the avatar: the first thing a new person sees
    try:
        png = await asyncio.to_thread(render)
        await message.answer_photo(BufferedInputFile(png, "welcome.png"), caption=caption, reply_markup=keyboard, parse_mode="HTML")
    except Exception:
        log.warning("welcome card failed, sending text", exc_info=True)
        await message.answer(caption, reply_markup=keyboard, parse_mode="HTML")
    # /start always brings the quick-action buttons back: people press it when they are gone
    await quick_keyboard.bring(message.bot, message.chat.id, force=True, text=(
        f"Быстрые действия — на кнопках внизу 👇 А еду можно просто написать или сказать голосом сюда, например {chat.EXAMPLE}." if day else
        "Быстрые действия — на кнопках внизу 👇 Для начала заполни анкету, и я всё посчитаю под тебя."))
    if group:
        await message.answer(f"✋ Ты в рейтинге чата «{html.escape(group.title)}». Очки — XP за тренировки, еду, воду и привычки; "
                             "итоги — по понедельникам прямо в чате.")
    if friend:
        await message.answer(f"🤝 Вы с {html.escape(name(friend))} теперь друзья! Рейтинг недели и дуэли — в приложении: Прогресс → Друзья.", parse_mode="HTML")


async def join_by_code(s, code: str, user: User):
    """The group behind the code with this user in its rating (and a hello in the chat); None for a stale code."""
    from backend.api import groups as group_api
    from backend.database.models import GroupChat

    g = await s.scalar(select(GroupChat).where(GroupChat.code == code, GroupChat.active.is_(True)))
    if g is None:
        return None
    if await group_api.join(s, g, user):
        group_api.post(s, g, f"✋ {name(user)} присоединяется к рейтингу чата!")
    await s.commit()
    return g


@router.message(Command("stats"))
async def stats(message: Message) -> None:
    uid = message.from_user and message.from_user.id
    admins = {int(x) for x in settings.admin_ids.replace(" ", "").split(",") if x.isdigit()}
    if uid not in admins:
        # not secret: the owner needs their id to put it into .env
        await message.answer(f"Статистика доступна только владельцу. Твой Telegram ID: <code>{uid}</code>.\n"
                             "Если это ты — допиши в .env строку ADMIN_IDS=этот_номер и перезапусти бота.", parse_mode="HTML")
        return
    async with SessionLocal() as s:
        await message.answer(await admin.summary(s), parse_mode="HTML")


_drafts: dict[int, str] = {}  # owner's chat id -> broadcast text waiting for "Отправить"


@router.message(Command("broadcast"))
async def broadcast(message: Message, command: CommandObject) -> None:
    uid = message.from_user and message.from_user.id
    if uid not in alerts.admin_ids():
        await message.answer("Эта команда только для владельца бота.")
        return
    text = (command.args or "").strip()
    if not text:
        await message.answer("Напиши текст после команды, например:\n/broadcast Новое в Nextly: задания недели 🏆")
        return
    _drafts[uid] = text
    async with SessionLocal() as s:
        n = await admin.broadcast_size(s)
    await message.answer(text)  # exactly what people will see
    await message.answer(f"☝️ Так увидят сообщение. Отправить {n} пользователям?", reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text=f"Отправить ({n})", callback_data="bc:send"), InlineKeyboardButton(text="Отмена", callback_data="bc:cancel")]]))


@router.callback_query(F.data.startswith("bc:"))
async def broadcast_answer(call: CallbackQuery) -> None:
    uid = call.from_user.id
    text = _drafts.pop(uid, None) if uid in alerts.admin_ids() else None
    if call.data == "bc:send" and text:
        async with SessionLocal() as s:
            n = await admin.queue_broadcast(s, text)
        await call.message.edit_text(f"✅ Рассылка поставлена в очередь: {n} получателей. Уйдёт за пару минут.")
    else:
        await call.message.edit_text("Рассылка отменена." if text or call.data == "bc:cancel" else "Этот черновик уже неактуален.")
    await call.answer()


@router.message(Command("delete"))
async def delete_cmd(message: Message) -> None:
    await message.answer(
        "Удалить аккаунт Nextly и все данные — анкету, дневник, тренировки, замеры, друзей и XP? "
        "Это нельзя отменить. Из резервных копий данные исчезнут в течение 14 дней.",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
            InlineKeyboardButton(text="Удалить всё", callback_data="del:yes"), InlineKeyboardButton(text="Отмена", callback_data="del:no")]]))


@router.callback_query(F.data.startswith("del:"))
async def delete_answer(call: CallbackQuery) -> None:
    if call.data == "del:yes":
        async with SessionLocal() as s:
            gone = await delete_account(s, call.from_user.id)
        await call.message.edit_text("Готово: аккаунт и данные удалены. Вернёшься: /start, и начнём с чистого листа."
                                     if gone else "Аккаунта уже нет, удалять нечего.")
    else:
        await call.message.edit_text("Удаление отменено, всё на месте.")
    await call.answer()


@router.callback_query(F.data.startswith("hb:"))
async def habit_tick(call: CallbackQuery) -> None:
    """✓ under a habit reminder: tick it without opening the app, and drop that button."""
    habit_id = int(call.data[3:]) if call.data[3:].isdigit() else 0
    async with SessionLocal() as s:
        h = await tick_from_bot(s, call.from_user.id, habit_id)
    if h is None:
        await call.answer("Этой привычки больше нет", show_alert=False)
        return
    await call.answer(f"Отмечено: {h.title} ✓")
    kb = call.message.reply_markup
    rows = [r for r in (kb.inline_keyboard if kb else []) if r[0].callback_data != call.data]
    try:
        await call.message.edit_reply_markup(reply_markup=InlineKeyboardMarkup(inline_keyboard=rows) if rows else None)
    except Exception:
        pass  # the message is too old to edit; the tick is saved anyway


@router.error()
async def on_error(event: ErrorEvent) -> bool:
    log.exception("Update handling failed", exc_info=event.exception)
    await alerts.report("бот", alerts.describe(event.exception))
    msg = event.update.message
    if msg:
        try:
            await msg.answer("Что-то пошло не так. Попробуй ещё раз чуть позже.")
        except Exception:
            pass
    return True


async def sync_menu_button(bot: Bot, shown: str | None) -> str | None:
    """Point the shared "Nextly" menu button at the current address if it changed; returns the address shown."""
    url = current_webapp_url()
    if not url.startswith("https://") or url == shown:
        return shown
    await bot.set_chat_menu_button(menu_button=MenuButtonWebApp(text="Nextly", web_app=WebAppInfo(url=url)))
    log.info("Кнопка меню обновлена: %s", url)
    return url


async def keep_menu_button(bot: Bot) -> None:
    """The "Nextly" button next to the message box always opens the current tunnel address.
    Message buttons keep the address they were sent with, so after a reconnect old ones show "no tunnel";
    this one follows every address change within ~10 s, no /start needed."""
    shown = None
    while True:
        try:
            shown = await sync_menu_button(bot, shown)
        except Exception:
            log.warning("Не удалось обновить кнопку меню, попробую снова", exc_info=True)
        await asyncio.sleep(10)


async def timing(handler, event, data):
    """How long each answer takes, by kind (journalctl -u nextly-bot | grep took): to see where the bot is slow."""
    started = time.perf_counter()
    try:
        return await handler(event, data)
    finally:
        m = event.message
        kind = event.event_type if not m else "voice" if m.voice or m.video_note else "photo" if m.photo else "command" if (m.text or "").startswith("/") else "text"
        log.info("took %s %.0f ms", kind, (time.perf_counter() - started) * 1000)


async def main() -> None:
    from backend.api import legal
    from backend.bot import star_billing
    from backend.core import stars_transport
    stars_transport.check_startup()
    legal.check_startup()
    logging.basicConfig(level=logging.INFO)
    if not settings.bot_token:
        raise SystemExit("BOT_TOKEN не задан в .env")
    sealed.check_startup()
    # The API initializes/migrates the database. Refuse to handle messages if
    # a valid-format replacement key cannot decrypt existing health records.
    async with engine.connect() as conn:
        await sealed.check_existing_key(conn)
    if not settings.webapp_url.startswith("https://"):
        log.warning("WEBAPP_URL не HTTPS — Telegram не откроет Mini App")
    dp = Dispatcher()
    dp.update.outer_middleware(timing)
    dp.message.outer_middleware(consent.gate)
    dp.callback_query.outer_middleware(consent.gate)
    dp.message.outer_middleware(quick_keyboard.middleware)
    dp.message.outer_middleware(tidy.middleware)
    dp.callback_query.outer_middleware(tidy.middleware)
    dp.include_router(star_billing.build_router())
    dp.include_router(groups.router)  # group chats only
    dp.include_router(router)
    dp.include_router(consent.router)
    dp.include_router(chat.owner)
    dp.include_router(progress.router)
    dp.include_router(habits.router)
    dp.include_router(sleep.router)
    dp.include_router(supplements.router)
    dp.include_router(todo.router)
    dp.include_router(chat.router)  # last: it takes any other text as food
    # Optional proxy for networks where api.telegram.org is blocked (http:// or socks5://).
    session = star_billing.bot_session()
    bot = Bot(settings.bot_token, session=session)
    bot.session.middleware(tidy.Answers())
    bot.session.middleware(icons.Polish())  # every keyboard: stock emoji off the labels, our icons on (see icons.py)

    def reminder_keyboard() -> InlineKeyboardMarkup | None:
        url = current_webapp_url()
        return open_app_keyboard(url) if url.startswith("https://") else None

    # runs alongside polling; the reference keeps the task from being garbage-collected
    if stars_transport.network_enabled():
        stars_retry_task = asyncio.create_task(star_billing.retry_forever())
    reminder_task = asyncio.create_task(reminders.run(bot, reminder_keyboard, current_webapp_url))
    outbox_task = asyncio.create_task(outbox.run(bot, reminder_keyboard))
    tidy_task = asyncio.create_task(tidy.forever(bot))
    card_task = asyncio.create_task(daycard.forever(bot))  # noqa: F841 - kept referenced, as the tasks above
    menu_task = asyncio.create_task(keep_menu_button(bot))
    if settings.speech_model:  # the first voice message after an update waited 10-20 s for the model to load
        speech_task = asyncio.create_task(asyncio.to_thread(speech.load))  # noqa: F841
    # start_polling fails right away if Telegram is unreachable at startup; keep retrying instead of exiting.
    profile_synced = False
    while True:
        try:
            if not profile_synced:  # first moment Telegram is reachable
                await profile.sync(bot)
                await bot.set_my_commands([BotCommand(command=c, description=d) for c, d in COMMANDS])
                me = (await bot.get_me()).username or ""
                USERNAME_FILE.write_text(me, encoding="utf-8")  # for invite links
                if settings.old_bot_token:
                    old_session = AiohttpSession(proxy=settings.bot_proxy) if settings.bot_proxy else None
                    moved_task = asyncio.create_task(moved.run(settings.old_bot_token, me, old_session))  # noqa: F841 - kept referenced
                await stickers.ensure(bot)
                await icons.ensure(bot)  # our line icons on buttons, if Telegram allows this bot to show them  # finds or makes Nex's sticker pack; without it the bot just sends no stickers
                profile_synced = True
            await dp.start_polling(bot, handle_as_tasks=not stars_transport.network_enabled())
            return
        except (TelegramNetworkError, TelegramServerError) as e:  # 5xx from Telegram itself is waited out, not a crash
            log.error("Нет связи с Telegram (%s). Проверь интернет/VPN или BOT_PROXY в .env. Повтор через 15 с…", e)
            await asyncio.sleep(15)


if __name__ == "__main__":
    asyncio.run(main())
