"""«Итоги месяца»: the user's own month in a few big numbers, shown as story slides in the app. The first week of a
month shows the month before; later on, this month so far."""
from collections import Counter
from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select

from backend.api.deps import get_or_create_user, telegram_user
from backend.api.stats import daily_series, targets
from backend.core import clock
from backend.database.db import AsyncSession, get_session
from backend.database.models import BodyMeasurement, Exercise, FoodLog, Product, Profile, WorkoutLog, WorkoutSet

router = APIRouter(prefix="/api")
MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"]


def default_month(today: date) -> date:
    first = today.replace(day=1)
    return (first - timedelta(days=1)).replace(day=1) if today.day <= 7 else first


@router.get("/month-wrap")
async def month_wrap(month: str | None = Query(None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$"), tg: dict = Depends(telegram_user),
                     session: AsyncSession = Depends(get_session)):
    return await wrap_numbers(session, await get_or_create_user(tg, session), month)


def tiles(w: dict) -> list[tuple[str, str]]:
    """The four biggest numbers of a month for its story card: value and label."""
    out = [(str(w["workouts"]), "тренировок"), (f"{w['tonnage']:,}".replace(",", " "), "кг поднято"),
           (str(w["in_norm"]), "дней в норме"), (str(w["logged_days"]), "дней с дневником")]
    if w["record"]:
        out[3] = (f"+{w['record']['step']:g}", f"кг: {w['record']['exercise'][:18]}")
    return out


async def wrap_numbers(session: AsyncSession, user, month: str | None) -> dict | None:
    today = clock.today()
    first = date.fromisoformat(f"{month}-01") if month else default_month(today)
    last = min((first + timedelta(days=32)).replace(day=1) - timedelta(days=1), today)
    if last < first:
        return None
    start, end = clock.local_start(first), clock.local_start(last + timedelta(days=1))
    series = await daily_series(session, user, first, last)
    t = targets(await session.get(Profile, user.id))
    logged = [d for d in series if d["kcal"] > 0]
    in_norm = sum(1 for d in logged if t and abs(d["kcal"] - t["calories"]) <= 0.1 * t["calories"])

    done = (WorkoutLog.user_id == user.id, WorkoutLog.completed_at.is_not(None), WorkoutLog.started_at >= start, WorkoutLog.started_at < end)
    logs = list(await session.execute(select(WorkoutLog.started_at, WorkoutLog.completed_at).where(*done)))
    minutes = sum(max(0, (c - s).total_seconds()) for s, c in logs) / 60
    tonnage = await session.scalar(select(func.sum(WorkoutSet.weight_kg * func.coalesce(WorkoutSet.reps, 0)))
                                   .join(WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id).where(*done)) or 0

    # the month's best lift against everything before it: the biggest step up, in kg
    month_max = dict((await session.execute(select(WorkoutSet.exercise_id, func.max(WorkoutSet.weight_kg))
                                            .join(WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id).where(*done)
                                            .group_by(WorkoutSet.exercise_id))).all())
    before = dict((await session.execute(select(WorkoutSet.exercise_id, func.max(WorkoutSet.weight_kg))
                                         .join(WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id)
                                         .where(WorkoutLog.user_id == user.id, WorkoutLog.started_at < start, WorkoutSet.exercise_id.in_(month_max or [0]))
                                         .group_by(WorkoutSet.exercise_id))).all())
    steps = [(kg - before[e], e, kg) for e, kg in month_max.items() if e in before and kg and kg > before[e]]
    record = None
    if steps:
        step, e, kg = max(steps)
        record = {"exercise": await session.scalar(select(Exercise.name).where(Exercise.id == e)), "kg": round(kg, 1), "step": round(step, 1)}

    from backend.database.food_history import text_col
    names = Counter((await session.scalars(select(text_col("name")).select_from(FoodLog).join(Product, Product.id == FoodLog.product_id).where(
        FoodLog.user_id == user.id, FoodLog.meal_type == "breakfast", FoodLog.logged_at >= start, FoodLog.logged_at < end))).all())
    weights = list(await session.scalars(select(BodyMeasurement.weight_kg).where(
        BodyMeasurement.user_id == user.id, BodyMeasurement.measured_on >= first, BodyMeasurement.measured_on <= last,
        BodyMeasurement.weight_kg.is_not(None)).order_by(BodyMeasurement.measured_on)))
    return {
        "month": first.isoformat()[:7], "title": MONTHS[first.month - 1], "complete": last.month != today.month or last.year != today.year,
        "days": len(series), "logged_days": len(logged), "in_norm": in_norm,
        "protein_avg": round(sum(d["protein"] for d in logged) / len(logged)) if logged else 0,
        "water_l": round(sum(d["water_ml"] for d in series) / 1000, 1),
        "workouts": len(logs), "minutes": round(minutes), "tonnage": round(tonnage),
        "record": record,
        "breakfast": ({"name": names.most_common(1)[0][0], "times": names.most_common(1)[0][1]} if names else None),
        "weight": ({"from": weights[0], "to": weights[-1]} if len(weights) >= 2 else None),
    }
