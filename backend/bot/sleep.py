"""Sleep in the chat: /sleep or «Сон» under «Сегодня» shows the week's nights, «спал 7 часов» or «лёг в 23:30, встал в 7:10» writes last night down."""
import asyncio
import re
from datetime import timedelta

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.types import BufferedInputFile, InlineKeyboardButton, Message
from sqlalchemy import select

from backend.api.daily import SLEEP, checkin_insight, save_checkin
from backend.api.sleep_diary import sleep_band
from backend.bot import posters, tidy
from backend.bot.chat import BTN_SLEEP, QUALITY_BTN, SLEEP_BTN, app_button, kb, labels, me, plural
from backend.core import clock
from backend.database.db import SessionLocal
from backend.database.models import DailyCheckin

router = Router()
router.message.filter(F.chat.type == "private")

ASKS = re.compile(r"^(?:мой\s+)?сон\W*$", re.I)
HOURS = re.compile(r"^(?:я\s+)?(?:сегодня\s+)?(?:сон|(?:по|про)?спала?)\s*:?\s*(\d{1,2}(?:[.,]\d)?)\s*(?:ч|час|часа|часов)?\.?\s*(?:(\d{1,2})\s*(?:м|мин|минут[аы]?)\.?)?\s*$", re.I)
SPAN = re.compile(r"^(?:я\s+)?(?:л[её]г(?:ла)?|уснула?|заснула?|спала?|сон)\D{0,12}(\d{1,2})[:.](\d\d)\D{1,25}(\d{1,2})[:.](\d\d)\W*$", re.I)


def slept_minutes(text: str) -> int | None:
    """Minutes of sleep a text tells, 1 to 16 hours; None when it isn't about that."""
    if m := SPAN.match(text):
        a, b, c, d = map(int, m.groups())
        if a > 23 or c > 23 or b > 59 or d > 59:
            return None
        got = (c * 60 + d - a * 60 - b) % (24 * 60)
    elif m := HOURS.match(text):
        got = round(float(m[1].replace(",", ".")) * 60) + int(m[2] or 0)
    else:
        return None
    return got if 60 <= got <= 16 * 60 else None


async def nights(session, user, days: int = 7) -> list[tuple]:
    """(day, sleep band or None) for the last days, today last."""
    today = clock.today()
    since = today - timedelta(days=days - 1)
    got = dict((await session.execute(select(DailyCheckin.day, DailyCheckin.sleep).where(
        DailyCheckin.user_id == user.id, DailyCheckin.day.between(since, today)))).all())
    return [(since + timedelta(days=i), got.get(since + timedelta(days=i))) for i in range(days)]


async def sleep_ask(message: Message, tg_user) -> None:
    async with SessionLocal() as s:
        user, _ = await me(s, tg_user)
        week = await nights(s, user)
        insight = await checkin_insight(s, user)
    known = [b for _, b in week if b]
    lines = [f"😴 <b>Сегодня: {SLEEP[week[-1][1]]}</b>" if week[-1][1] else "😴 <b>Сколько спал сегодня?</b>\nНажми или напиши, например «спал 7 часов»."]
    if known:
        good = sum(b >= 3 for b in known)
        lines.append(f"7 часов и больше: {good} из {len(known)} {plural(len(known), 'ночи', 'ночей', 'ночей')} за неделю.")
    if insight:
        lines.append(f"\n💡 {insight}")
    markup = kb([InlineKeyboardButton(text=t, callback_data=f"sn:{v}") for t, v in SLEEP_BTN], [app_button("Весь сон", "open=progress")])
    png = await asyncio.to_thread(posters.sleep, week)
    sent = await message.answer_photo(BufferedInputFile(png, "sleep.jpg"), caption="\n".join(lines), parse_mode="HTML", reply_markup=markup)
    await tidy.later(message.chat.id, sent.message_id)


@router.message(Command("sleep"))
@router.message(F.text.in_(labels(BTN_SLEEP)))
async def sleep_cmd(message: Message) -> None:
    await sleep_ask(message, message.from_user)
    await tidy.later(message.chat.id, message.message_id, tidy.SOON)


async def by_text(message: Message, text: str) -> bool:
    if ASKS.match(text):
        await sleep_cmd(message)
        return True
    minutes = slept_minutes(text)
    if minutes is None:
        return False
    async with SessionLocal() as s:
        user, _ = await me(s, message.from_user)
        await save_checkin(s, user, sleep_band(minutes), None)
    h, m = divmod(minutes, 60)
    sent = await message.answer(f"Сон: {h} ч{f' {m} мин' if m else ''}. Каким он был?",
                                reply_markup=kb([InlineKeyboardButton(text=t, callback_data=f"sq:{v}") for t, v in QUALITY_BTN]))
    await tidy.later(message.chat.id, sent.message_id)
    return True
