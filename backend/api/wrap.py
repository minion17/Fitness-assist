"""Private, calendar-month recap computed only from the owner's diary records."""
from collections import Counter, defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select, or_
from backend.api.deps import get_or_create_user, telegram_user
from backend.api.stats import daily_series, targets
from backend.api.daily import active_days
from backend.core.week_recap import is_strike_day
from backend.core import clock
from backend.core.nutrition import day_goals
from backend.core.streetlift_records import STREETLIFT_IDS
from backend.database.db import AsyncSession, get_session
from backend.database.food_history import text_col
from backend.database.models import BodyMeasurement, Exercise, FoodLog, HabitCheck, Product, Profile, WorkoutLog, WorkoutSet

router = APIRouter(prefix="/api")
MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"]


def default_month(today: date) -> date:
    first = today.replace(day=1)
    return (first - timedelta(days=1)).replace(day=1) if today.day <= 7 else first


@router.get("/month-wrap")
async def month_wrap(month: str | None = Query(None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$"), tg: dict = Depends(telegram_user),
                     session: AsyncSession = Depends(get_session)):
    return await wrap_numbers(session, await get_or_create_user(tg, session), month)


def month_bounds(today: date, month: str | None) -> tuple[date, date] | None:
    try:
        first = date.fromisoformat(f"{month}-01") if month else default_month(today)
        if not month or month == first.isoformat()[:7]:
            if first > today:
                return None
            next_first = date(first.year + (first.month == 12), first.month % 12 + 1, 1)
            return first, min(next_first - timedelta(days=1), today)
    except (ValueError, OverflowError):
        pass
    raise HTTPException(422, "Выбери календарный месяц")


def tiles(w: dict) -> list[tuple[str, str]]:
    """Old bot card contract retained for callers outside the recap API."""
    return [(str(w["workouts"]), "тренировок"), (str(w["strike_days"]), "ударных дней"),
            (str(w["logged_days"]), "дней с дневником"), (f"{w['water_l']:g}", "л воды по записям")]


def frequent_food(entries) -> dict | None:
    # Multiple edits/portions in one meal are not multiple meals. Group by the
    # historical display name (rather than today's catalog name), date and meal slot.
    places: dict[str, set] = defaultdict(set)
    for name, at, meal, slot in entries:
        if name and name.strip():
            places[name.strip()].add((clock.local(at).date(), meal, slot if meal == "snack" else None))
    if not places:
        return None
    high = max(map(len, places.values()))
    names = sorted((name for name, occasions in places.items() if len(occasions) == high), key=lambda n: (n.casefold(), n))
    return {"names": names[:3], "times": high, "tied": len(names) > 1}


async def wrap_numbers(session: AsyncSession, user, month: str | None) -> dict | None:
    today = clock.today()
    bounds = month_bounds(today, month)
    if bounds is None:
        return None
    first, last = bounds
    start, end = clock.local_start(first), clock.local_start(last + timedelta(days=1))
    series = await daily_series(session, user, first, last, include_logged=True)
    profile = await session.get(Profile, user.id)
    day_goals(targets(profile), profile, series)
    logged = [d for d in series if d["food_logged"]]
    in_norm = sum(1 for d in logged if d.get("goal") and abs(d["kcal"] - d["goal"]) <= 0.1 * d["goal"])
    checks = Counter(await session.scalars(select(HabitCheck.day).where(
        HabitCheck.user_id == user.id, HabitCheck.day >= first, HabitCheck.day <= last)))
    domains = [sum((d["food_logged"], d["water_ml"] > 0, d["workouts"] > 0, checks[date.fromisoformat(d["date"])] > 0)) for d in series]
    # Weekly and monthly posters use the same established product definition.
    # Frozen streak days are not in active_days() and are never earned activity.
    activity = await active_days(session, user, first)
    strikes = sum(is_strike_day(activity.get(date.fromisoformat(d["date"]), {})) for d in series)
    # Completed month membership follows the same date as the progress calendar.
    done = (WorkoutLog.user_id == user.id, WorkoutLog.completed_at >= start, WorkoutLog.completed_at < end)
    logs = list(await session.execute(select(WorkoutLog.started_at, WorkoutLog.completed_at).where(*done)))
    minutes = sum(max(0, (c - s).total_seconds()) for s, c in logs) / 60
    tonnage = await session.scalar(select(func.sum(WorkoutSet.weight_kg * func.coalesce(WorkoutSet.reps, 0)))
                                   .join(WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id).where(*done)) or 0

    # A record is specifically the highest registered *external working weight*
    # (not a 1RM prediction, reps/volume PR or a claim of physiological gain).
    # Exclude assisted/bodyweight movements, time-only sets, unfinished logs,
    # and invalid zero weights. Require a genuine completed earlier baseline.
    valid = (WorkoutSet.weight_kg > 0, WorkoutSet.weight_kg < 10000, WorkoutSet.reps > 0,
             WorkoutSet.assistance.is_(None), Exercise.is_bodyweight.is_(False),
             or_(Exercise.source_id.is_(None), Exercise.source_id.notin_(set(STREETLIFT_IDS) | {"Band_Assisted_Pull-Up", "NEXTLY_Wall_Pushup", "Incline_Push-Up"})),
             or_(Exercise.category.is_(None), Exercise.category.in_(["strength", "powerlifting", "olympic weightlifting", "strongman"])))
    query = select(WorkoutSet.exercise_id, func.max(WorkoutSet.weight_kg)).join(
        WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id).join(Exercise, Exercise.id == WorkoutSet.exercise_id)
    month_max = dict((await session.execute(query.where(*done, *valid).group_by(WorkoutSet.exercise_id))).all())
    before = dict((await session.execute(query.where(WorkoutLog.user_id == user.id, WorkoutLog.completed_at < start,
        WorkoutSet.exercise_id.in_(month_max or [0]), *valid).group_by(WorkoutSet.exercise_id))).all())
    steps = [(round(kg - before[e], 1), e, round(kg, 1)) for e, kg in month_max.items()
             if e in before and round(kg - before[e], 1) > 0]
    record = None
    if steps:
        step, e, kg = max(steps, key=lambda r: (r[0], -r[1]))
        record = {"exercise": await session.scalar(select(Exercise.name).where(Exercise.id == e)), "kg": kg, "step": step}

    entries = (await session.execute(select(text_col("name"), FoodLog.logged_at, FoodLog.meal_type, FoodLog.snack_slot)
        .select_from(FoodLog).join(Product, Product.id == FoodLog.product_id).where(
        FoodLog.user_id == user.id, FoodLog.logged_at >= start, FoodLog.logged_at < end, FoodLog.amount_g > 0))).all()
    names = Counter(name for name, _, meal, _ in entries if meal == "breakfast" and name)
    weights = list(await session.scalars(select(BodyMeasurement.weight_kg).where(
        BodyMeasurement.user_id == user.id, BodyMeasurement.measured_on >= first, BodyMeasurement.measured_on <= last,
        BodyMeasurement.weight_kg.is_not(None)).order_by(BodyMeasurement.measured_on)))
    return {
        "month": first.isoformat()[:7], "title": MONTHS[first.month - 1], "complete": first < today.replace(day=1),
        "start": first.isoformat(), "end": last.isoformat(), "days": len(series), "logged_days": len(logged), "in_norm": in_norm,
        "protein_avg": round(sum(d["protein"] for d in logged) / len(logged)) if logged else 0,
        "water_l": round(sum(d["water_ml"] for d in series) / 1000, 3),
        "water_days": sum(d["water_ml"] > 0 for d in series), "workouts": len(logs), "minutes": round(minutes), "tonnage": round(tonnage),
        "active_days": sum(n >= 1 for n in domains), "strike_days": strikes, "multi_domain_days": sum(n >= 2 for n in domains), "habits": sum(checks.values()),
        "record": record, "record_count": len(steps), "food_highlight": frequent_food(entries),
        "breakfast": ({"name": names.most_common(1)[0][0], "times": names.most_common(1)[0][1]} if names else None),
        "weight": ({"from": weights[0], "to": weights[-1]} if len(weights) >= 2 else None),
    }


async def make_month_media(session, user, month: str | None, skin: str, theme: str | None):
    from backend.api import legal, week_poster
    from backend.bot.month_poster import render_month
    import asyncio
    if legal.ready() and not legal.agreed(user):
        raise HTTPException(403, "Сначала подтверди актуальное согласие")
    w = await wrap_numbers(session, user, month)
    if w is None or w["active_days"] == 0:
        raise HTTPException(404, "За этот месяц нет записей для постера")
    if week_poster._render_slots.locked():
        raise HTTPException(429, "Постеры готовятся, попробуй ещё раз через несколько секунд")
    theme = theme or (user.theme if user.theme in ("dark", "green", "light") else "dark")
    async with week_poster._render_slots:
        data = await asyncio.to_thread(render_month, w, theme, user.accent, skin)
    return data, w
