"""One thing worth noticing in the week's data, for the Sunday summary. Plain counting, no AI: it only says what the
numbers show, and nothing when they show nothing."""
from datetime import date, timedelta

from sqlalchemy import select

from backend.database.food_history import nutrient_col
from backend.core import clock
from backend.core.clock import local_start
from backend.database.models import FoodLog, Product

MIN_GAP = 250  # kcal: a smaller difference between weekends and weekdays is noise
LATE_HOUR = 21


def plural_days(k: int) -> str:
    return "день" if k % 10 == 1 and k % 100 != 11 else "дня" if k % 10 in (2, 3, 4) and k % 100 not in (12, 13, 14) else "дней"


def weekend_gap(days: list[dict]) -> str | None:
    """days: daily_series rows. Weekends against weekdays, once there are 4+ weekdays and 2 weekend days logged."""
    logged = [(date.fromisoformat(d["date"]).weekday(), d["kcal"]) for d in days if d["kcal"] > 0]
    week = [k for wd, k in logged if wd < 5]
    end = [k for wd, k in logged if wd >= 5]
    if len(week) < 4 or len(end) < 2:
        return None
    a, b = sum(end) / len(end), sum(week) / len(week)
    if abs(a - b) < MIN_GAP or abs(a - b) / b < 0.15:
        return None
    return f"В выходные ты ешь на {round(abs(a - b), -1):.0f} ккал {'больше' if a > b else 'меньше'}, чем в будни ({round(a):,} против {round(b):,}).".replace(",", " ")


def protein_gap(days: list[dict], goal: dict | None) -> str | None:
    """Protein well under the norm on average, over 4+ logged days."""
    rows = [d["protein"] for d in days if d["kcal"] > 0]
    if not goal or len(rows) < 4:
        return None
    avg = sum(rows) / len(rows)
    if avg >= goal["protein"] * 0.85:
        return None
    return (f"Белка в среднем {round(avg)} г при норме {round(goal['protein'])}. Добавь к одному приёму порцию творога, "
            "яиц или курицы, и разрыв закроется.")


async def late_eating(session, user, today: date) -> str | None:
    """Evenings after LATE_HOUR that carried over a third of the day's calories, 3+ of the last 7 days."""
    rows = await session.execute(
        select(FoodLog.logged_at, FoodLog.amount_g, nutrient_col("kcal")).join(Product, Product.id == FoodLog.product_id)
        .where(FoodLog.user_id == user.id, FoodLog.logged_at >= local_start(today - timedelta(days=6))))
    total: dict[date, float] = {}
    late: dict[date, float] = {}
    for at, grams, kcal in rows:
        t = clock.local(at)
        total[t.date()] = total.get(t.date(), 0) + grams * kcal / 100
        if t.hour >= LATE_HOUR:
            late[t.date()] = late.get(t.date(), 0) + grams * kcal / 100
    heavy = [d for d, k in late.items() if total[d] >= 800 and k / total[d] > 1 / 3]
    if len(heavy) < 3:
        return None
    return f"В {len(heavy)} {plural_days(len(heavy))} из 7 больше трети калорий пришлось на время после {LATE_HOUR}:00."


async def week_finding(session, user, today: date, days: list[dict], goal: dict | None) -> str | None:
    from backend.api.daily import checkin_insight

    return (await checkin_insight(session, user)) or weekend_gap(days) or protein_gap(days, goal) or await late_eating(session, user, today)
