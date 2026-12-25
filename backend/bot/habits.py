"""Habits in the chat: /habits or the «Привычки» button shows today's list, a tap ticks or unticks; «отметь витамины» does it in words."""
import re

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message
from fastapi import HTTPException

from backend.api.habits import HabitIn, add_habit, habit_list, tick_from_bot
from backend.bot import tidy
from backend.bot.chat import BTN_HABITS, app_button, kb, labels, me, tgd
from backend.database.db import SessionLocal

router = Router()
router.message.filter(F.chat.type == "private")

ASKS = re.compile(r"^(?:мои\s+)?привычки\W*$", re.I)
NEW = re.compile(r"^(?:новая\s+привычка|добавь\s+привычку)\s*:?\s+(.+)$", re.I | re.S)
TICK = re.compile(r"^(?:отметь|отметить|отметила?|сделала?|сделано|выполнила?|готово|✓|✅)\s*:?\s*(?:привычк[уи]\s+)?(.+)$", re.I | re.S)


def _stems(text: str) -> list[str]:
    return [w[:5] for w in re.findall(r"\w+", text.lower().replace("ё", "е"))]


def named(text: str, habits: list[dict]) -> list[dict] | None:
    """The habits a text names, or None unless every part of it is one: «отметь омлет» stays food."""
    m = TICK.match(text)
    if not m:  # just the title, word for word
        return [h for h in habits if h["title"].casefold() == text.rstrip(".!").casefold()] or None
    found = []
    whole = [h for h in habits if _stems(h["title"]) == _stems(m[1])]  # a title may itself hold «и» or a comma
    for part in [] if whole else re.split(r"\s*,\s*|\s+и\s+", m[1]):
        words = _stems(part)
        hit = [h for h in habits if words and all(w in _stems(h["title"]) for w in words)]
        exact = [h for h in hit if _stems(h["title"]) == words]
        if len(exact or hit) != 1:  # none, or two that fit: don't guess
            return None
        found += exact or hit
    return whole or found


def view(habits: list[dict], note: str = "") -> tuple[str, InlineKeyboardMarkup | None]:
    if not habits:
        return ("Привычек пока нет. Напиши, например: «новая привычка читать 10 минут», или выбери готовые в приложении.",
                kb([app_button("Выбрать привычки", "open=habits")]))
    done = sum(h["done"] for h in habits)
    head = "Все привычки на сегодня отмечены 🎉" if done == len(habits) else f"Привычки сегодня: {done} из {len(habits)}. Нажми, чтобы отметить."
    rows = []
    for h in habits:
        title = h["title"] if h["emoji"] == "✅" else f"{h['emoji']} {h['title']}"  # ✅ is the default emoji and here means «done»
        streak = f" · {h['streak']} дн." if h["streak"] > 1 else ""
        # the state to set, not a toggle: a double tap can't undo itself
        rows.append([InlineKeyboardButton(text=f"{'✅' if h['done'] else '▫️'} {title}{streak}", callback_data=f"hc:{h['id']}:{int(not h['done'])}")])
    return f"{note}\n{head}" if note else head, kb(*rows, [app_button("Все привычки", "open=habits")])


async def today(tg_user) -> list[dict]:
    async with SessionLocal() as s:
        user, _ = await me(s, tg_user)
        return await habit_list(s, user)


async def show(message: Message, habits: list[dict], note: str = "") -> None:
    text, markup = view(habits, note)
    sent = await message.answer(text, reply_markup=markup)
    await tidy.later(message.chat.id, sent.message_id)
    await tidy.later(message.chat.id, message.message_id, tidy.SOON)


@router.message(Command("habits"))
@router.message(F.text.in_(labels(BTN_HABITS)))
async def habits_cmd(message: Message) -> None:
    await show(message, await today(message.from_user))


async def by_text(message: Message, text: str) -> bool:
    """Typed or spoken: «привычки», «новая привычка …», «отметь витамины и сон», or a habit's exact title. False: not about habits."""
    if ASKS.match(text):
        await habits_cmd(message)
        return True
    if m := NEW.match(text):
        title = m[1].strip().rstrip(".")
        if len(title) > 40:
            await message.answer("Название длинноватое: до 40 символов.")
            return True
        async with SessionLocal() as s:
            await me(s, message.from_user)
            try:
                habits, note = await add_habit(HabitIn(title=title[:1].upper() + title[1:]), tgd(message.from_user), s), "Добавил привычку."
            except HTTPException as e:  # eight already, or one with this title
                await s.rollback()
                habits, note = await today(message.from_user), f"{e.detail}."
        await show(message, habits, note)
        return True
    if len(text) > 120:
        return False
    hits = named(text, await today(message.from_user))
    if not hits:
        return False
    async with SessionLocal() as s:
        for h in hits:
            await tick_from_bot(s, message.from_user.id, h["id"])
    await show(message, await today(message.from_user), "Отметил: " + ", ".join(h["title"] for h in hits) + ".")
    return True


@router.callback_query(F.data.regexp(r"^hc:\d{1,9}:[01]$"))
async def habit_tap(call: CallbackQuery) -> None:
    _, habit_id, done = call.data.split(":")
    async with SessionLocal() as s:
        h = await tick_from_bot(s, call.from_user.id, int(habit_id), done == "1")
    await call.answer("Этой привычки больше нет" if h is None else f"Отмечено: {h.title} ✓" if done == "1" else f"Снял отметку: {h.title}")
    text, markup = view(await today(call.from_user))
    try:
        await call.message.edit_text(text, reply_markup=markup)
    except Exception:
        pass  # the same state (a double tap) or a message too old to edit; the tick is saved anyway
