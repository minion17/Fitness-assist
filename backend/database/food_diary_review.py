"""Optional user declarations. These are not objective verification of intake."""
from datetime import date, datetime
from hashlib import sha256
import json
from math import isfinite, fsum
from datetime import timedelta, timezone

from sqlalchemy import Date, DateTime, ForeignKey, String, select
from sqlalchemy.orm import Mapped, mapped_column

from backend.core import clock
from backend.database.db import Base
from backend.database.models import FoodLog


class FoodDiaryReview(Base):
    __tablename__ = "food_diary_reviews"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    fingerprint: Mapped[str] = mapped_column(String(64))
    confirmed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class NutritionReviewSetting(Base):
    __tablename__ = "nutrition_review_settings"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    enabled: Mapped[bool] = mapped_column(default=False)
    last_proposed_at: Mapped[date | None] = mapped_column(Date)
    last_applied_at: Mapped[date | None] = mapped_column(Date)


def fingerprint(day, rows):
    if not rows:
        return None, None
    total = []
    values = []
    for row in rows:
        s = row.nutrition_snapshot
        if not s or not isfinite(row.amount_g) or row.amount_g <= 0:
            return None, None
        if any(not isinstance(s.get(k), (int, float)) or not isfinite(s[k]) or s[k] < 0
               for k in ("kcal", "protein_g", "fat_g", "carbs_g")):
            return None, None
        total.append(row.amount_g * s["kcal"] / 100)
        values.append([row.id, row.product_id, row.amount_g, row.meal_type, row.snack_slot, row.unit, row.qty,
                       row.logged_at.astimezone(timezone.utc).isoformat(), s])
    # Day boundaries bind confirmation to the user's timezone, even for an empty overnight interval.
    bounds = [clock.local_start(d).astimezone(timezone.utc).isoformat() for d in (day, day + timedelta(days=1))]
    try:
        digest = sha256(json.dumps([bounds, values], sort_keys=True, allow_nan=False).encode()).hexdigest()
    except (ValueError, TypeError):
        return None, None
    kcal = fsum(total)
    return (digest, kcal) if isfinite(kcal) and kcal > 0 else (None, None)


async def reviews(session, user_id, since, until):
    """One bounded query per owner, return current state; edits invalidate without rewriting diary rows."""
    logs = (await session.scalars(select(FoodLog).where(
        FoodLog.user_id == user_id, FoodLog.logged_at >= clock.local_start(since),
        FoodLog.logged_at < clock.local_start(until + timedelta(days=1))).order_by(FoodLog.id))).all()
    saved = {r.day: r for r in await session.scalars(select(FoodDiaryReview).where(
        FoodDiaryReview.user_id == user_id, FoodDiaryReview.day.between(since, until)))}
    groups = {}
    for row in logs:
        groups.setdefault(clock.local(row.logged_at).date(), []).append(row)
    result = {}
    for offset in range((until - since).days + 1):
        day = since + timedelta(days=offset)
        rows = groups.get(day, [])
        digest, kcal = fingerprint(day, rows)
        complete = digest is not None and day in saved and saved[day].fingerprint == digest
        result[day] = dict(day=day.isoformat(), complete=complete, eligible=digest is not None,
                           num_entries=len(rows), digest=digest, kcal=kcal)
    return result
