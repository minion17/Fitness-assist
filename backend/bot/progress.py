"""Progress in the chat: the period's results, the streak and which muscles a workout loads, counted by the app's own functions."""
import asyncio
import re
from datetime import timedelta
from functools import partial

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.types import BufferedInputFile, CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, InputMediaPhoto, Message
from sqlalchemy import func, select

from backend.bot import posters, supplements
from backend.bot.chat import MONTHS, app_button, kb, liters, me, n, need_profile, tgd
from backend.core import clock
from backend.core.nutrition import day_goals
from backend.database.db import SessionLocal
from backend.database.models import BodyMeasurement, DailyCheckin, HabitCheck, Profile, ProgramDay, User

ASKS_PROGRESS = re.compile(r"^(?:мой\s+)?прогресс\W*$", re.I)
ASKS_STREAK = re.compile(r"^(?:моя\s+)?серия(?:\s+дней)?\W*$", re.I)

router = Router()
router.message.filter(F.chat.type == "private")

# as in frontend/src/muscles.ts
MUSCLES = {"chest": "грудь", "shoulders": "плечи", "biceps": "бицепс", "triceps": "трицепс", "forearms": "предплечья", "abdominals": "пресс",
           "lats": "широчайшие", "middle back": "середина спины", "lower back": "поясница", "traps": "трапеции", "neck": "шея",
           "glutes": "ягодицы", "quadriceps": "квадрицепс", "hamstrings": "бицепс бедра", "adductors": "приводящие бедра",
           "abductors": "отводящие бедра", "calves": "икры"}


def muscle_shares(day: ProgramDay) -> list[tuple[str, int]]:
    """The main muscles of a day with their share of the work: a set is 1 for a main muscle and ½ for a helper (the app's rule)."""
    load: dict[str, float] = {}
    main: set[str] = set()
    for i in day.items:
        main.update(i.exercise.primary_muscles or [])
        for muscles, weight in ((i.exercise.primary_muscles, 1.0), (i.exercise.secondary_muscles, 0.5)):
            for m in muscles or []:
                load[m] = load.get(m, 0) + weight * i.sets
    total = sum(load.values())
    exact = {m: v / total * 100 for m, v in sorted(load.items(), key=lambda x: -x[1])}
    # whole percents that add up to 100, rounded as on the app's card: the largest remainders get the missing points
    up = sorted(exact, key=lambda m: -(exact[m] % 1))[:round(sum(v % 1 for v in exact.values()))]
    return [(m, int(v) + (m in up)) for m, v in exact.items() if m in main]


async def muscle_lines(session, user: User, day: ProgramDay) -> list[str]:
    """What the day loads, and which of it hasn't recovered yet (the app's «Готовность мышц»)."""
    from backend.api.library import readiness

    shares = muscle_shares(day)
    if not shares:
        return []
    lines = ["🎯 " + ", ".join(f"{MUSCLES.get(m, m)} {p}%" for m, p in shares[:4])]
    state = await readiness(session, user.id)
    tired = [MUSCLES.get(m, m) for m, _ in shares if m in state and state[m]["ready"] < 0.75]
    if tired:
        lines.append(f"⏳ Ещё не восстановились: {', '.join(tired)}. Начни с лёгкого веса или поменяй день.")
    return lines


async def sleep_line(session, user: User, since, until) -> str | None:
    nights = list(await session.scalars(select(DailyCheckin.sleep).where(
        DailyCheckin.user_id == user.id, DailyCheckin.day.between(since, until), DailyCheckin.sleep.is_not(None))))
    return f"😴 7 часов сна и больше: {sum(s >= 3 for s in nights)} из {len(nights)} ночей" if nights else None


async def period_poster(session, user: User, profile: Profile, since, until, word: str) -> partial:
    """The period's poster: calories by day against the norm, and what the diary holds besides food.
    A week gets the tall poster people also post to stories."""
    from backend.api.stats import daily_series, targets

    if word == "недели":
        from backend.api.week_poster import collect
        from backend.bot.week_poster import week_still

        return partial(week_still, await collect(session, user, since, until), user.theme, user.accent)

    days = await daily_series(session, user, since, until)
    day_goals(targets(profile), profile, days)
    logged = [d for d in days if d["kcal"]]
    water = [d["water_ml"] for d in days if d["water_ml"]]
    slept = list(await session.scalars(select(DailyCheckin.sleep).where(
        DailyCheckin.user_id == user.id, DailyCheckin.day.between(since, until), DailyCheckin.sleep.is_not(None))))
    ticks = await session.scalar(select(func.count()).where(HabitCheck.user_id == user.id, HabitCheck.day.between(since, until)))
    weights = list(await session.scalars(select(BodyMeasurement.weight_kg).where(
        BodyMeasurement.user_id == user.id, BodyMeasurement.weight_kg.is_not(None), BodyMeasurement.measured_on.between(since, until))
        .order_by(BodyMeasurement.measured_on)))
    pills = await supplements.taken_days(session, user.id, since, until)
    delta = round(weights[-1] - weights[0], 1) if len(weights) > 1 else None
    items = [("flame", n(sum(d["kcal"] for d in logged) / len(logged)) if logged else "—", "ккал в день"),
             ("dumbbell", str(sum(d["workouts"] for d in days)), "тренировок"),
             ("drop", f"{liters(sum(water) / len(water))} л" if water else "—", "воды в день"),
             ("moon", f"{sum(s >= 3 for s in slept)} из {len(slept)}" if slept else "—", "ночей по 7+ ч"),
             ("check", str(ticks), "привычек"),
             ("scale", f"{delta:+.1f} кг".replace(".", ",").replace("-", "−") if delta else "0 кг" if delta == 0 else "—", "вес")]
    if pills:  # someone who tracks supplements sees them instead of the calories' average, which the bars show anyway
        items[0] = ("pill", f"{pills} дн.", "с БАДами")
    return partial(posters.period, "Итоги", word, [{k: d.get(k) for k in ("date", "kcal", "goal")} for d in days], items,
                   f"{since.day}.{since.month:02d} – {until.day}.{until.month:02d}")


def bounds(period: str) -> tuple:
    today = clock.today()
    return (today - timedelta(days=today.weekday()) if period == "week" else today.replace(day=1)), today


async def period_text(session, user: User, profile: Profile, period: str) -> str:
    """This calendar week or month so far, the same periods and rules as on the app's «Прогресс»."""
    from backend.api.stats import daily_series, targets

    since, today = bounds(period)
    goal = targets(profile)
    days = await daily_series(session, user, since, today, include_logged=True)
    day_goals(goal, profile, days)
    logged = [d for d in days if d["food_logged"]]
    water = [d["water_ml"] for d in days if d["water_ml"]]
    lines = [f"📊 <b>{'Эта неделя' if period == 'week' else 'Этот месяц'}</b> · с {since.day} {MONTHS[since.month - 1]}", ""]
    if logged:
        k = len(logged)
        avg = lambda f: sum(d[f] for d in logged) / k  # noqa: E731
        lines += [f"🔥 В среднем {n(avg('kcal'))} ккал при норме {n(avg('goal'))}",
                  f"Б {n(avg('protein'))} · Ж {n(avg('fat'))} · У {n(avg('carbs'))} г",
                  f"✅ В норме: {sum(abs(d['kcal'] - d['goal']) <= 0.1 * d['goal'] for d in logged)} из {k} дней с записями"]
    if water:
        lines.append(f"💧 Вода: {liters(sum(water) / len(water))} л в день")
    if done := sum(d["workouts"] for d in days):
        lines.append(f"💪 Тренировок: {done}")
    if sleep := await sleep_line(session, user, since, today):
        lines.append(sleep)
    if pills := await supplements.taken_days(session, user.id, since, today):
        lines.append(f"💊 БАДы: дней с отметками {pills}")
    weights = list(await session.scalars(select(BodyMeasurement.weight_kg).where(
        BodyMeasurement.user_id == user.id, BodyMeasurement.weight_kg.is_not(None), BodyMeasurement.measured_on >= since)
        .order_by(BodyMeasurement.measured_on)))
    if len(weights) > 1:
        lines.append(f"⚖️ Вес: {weights[-1] - weights[0]:+.1f} кг".replace(".", ","))
    if len(lines) == 2:
        lines.append("Пока нет записей. Напиши, что ешь, и здесь появятся цифры.")
    return "\n".join(lines)


def period_keyboard(period: str) -> InlineKeyboardMarkup:
    return kb([InlineKeyboardButton(text=("✓ " if period == p else "") + label, callback_data=f"pg:{p}") for p, label in (("week", "Неделя"), ("month", "Месяц"))],
              [app_button("Открыть прогресс", "open=progress")])


@router.message(Command("progress"))
@router.message(F.text.regexp(ASKS_PROGRESS))
async def progress_cmd(message: Message) -> None:
    async with SessionLocal() as session:
        user, profile = await me(session, message.from_user)
        if profile is None:
            await need_profile(message)
            return
        text = await period_text(session, user, profile, "week")
        card = await period_poster(session, user, profile, *bounds("week"), "недели")
    await message.answer_photo(BufferedInputFile(await asyncio.to_thread(card), "progress.jpg"), caption=text, parse_mode="HTML", reply_markup=period_keyboard("week"))


@router.callback_query(F.data.in_({"pg:week", "pg:month"}))
async def progress_period(call: CallbackQuery) -> None:
    period = call.data[3:]
    async with SessionLocal() as session:
        user, profile = await me(session, call.from_user)
        text = await period_text(session, user, profile, period) if profile else None
        card = profile and await period_poster(session, user, profile, *bounds(period), "недели" if period == "week" else "месяца")
    await call.answer()
    if text:
        try:
            png = await asyncio.to_thread(card)
            await call.message.edit_media(InputMediaPhoto(media=BufferedInputFile(png, "progress.jpg"), caption=text, parse_mode="HTML"), reply_markup=period_keyboard(period))
        except Exception:
            pass  # a second tap on the same period: "message is not modified"


@router.message(Command("streak"))
@router.message(F.text.regexp(ASKS_STREAK))
async def streak_cmd(message: Message) -> None:
    from backend.api.daily import streak_details
    from backend.bot.cards import plural_days

    async with SessionLocal() as session:
        _, profile = await me(session, message.from_user)
        if profile is None:
            await need_profile(message)
            return
        s = await streak_details(tgd(message.from_user), session)
    k = s["streak"]
    lines = [f"🔥 <b>{k} {plural_days(k)} подряд</b>", "",
             "Сегодня уже засчитан ✓" if s["today_done"] else
             "Сегодня ещё не засчитан. Любая запись сохранит серию: еда, вода, тренировка или привычка." if k else
             "Любая запись сегодня запускает серию: еда, вода, тренировка или привычка.",
             f"\nРекорд: {s['best']} {plural_days(s['best'])}", f"Активных дней: {s['active_30']} из 30"]
    if goal := s["next_milestone"]:
        lines.append(f"До серии в {goal} {plural_days(goal)}: ещё {goal - k}")
    week = [d["state"] in ("on", "frozen") for d in s["days"][-7:]]
    png = await asyncio.to_thread(posters.streak, k, week, s["best"], s["today_done"])
    await message.answer_photo(BufferedInputFile(png, "streak.jpg"), caption="\n".join(lines), parse_mode="HTML", reply_markup=kb([app_button("Открыть календарь", "open=streak")]))
