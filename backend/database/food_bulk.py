"""Exactly-once effects for acknowledged bulk food writes and cancellation."""
from dataclasses import dataclass
from datetime import date
from hashlib import sha256
import json
from uuid import UUID
from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from backend.core import clock
from backend.database.db import AsyncSession
from backend.database.models import FoodBulkRequest, FoodLog
from backend.database import economy as economy_v2
from backend.database.rewards import settle_meal_xp

class BulkFoodIn(BaseModel):
    client_request_id: UUID | None = None

@dataclass(frozen=True)
class BulkKey:
    request_id: str
    fingerprint: str

CANCELLED = "cancelled"  # never a SHA-256 digest; no deleted nutrition retained

async def lock_bulk(session: AsyncSession, user_id: int, request_id: str) -> None:
    await economy_v2.lock_owner(session,user_id)
    await session.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(
        f"nextly-food-bulk:{user_id}:{request_id}", 0))))

async def begin_bulk(session: AsyncSession, user_id: int, operation: str, body: BulkFoodIn) -> tuple[BulkKey | None, dict | None]:
    """Check before mutable-source validation; replay is an acknowledgement, not reconstruction."""
    await economy_v2.lock_owner(session,user_id)
    if body.client_request_id is None:
        return None, None
    request_id = str(body.client_request_id)
    data = body.model_dump(mode="json", exclude={"client_request_id"})
    fingerprint = sha256(json.dumps([operation, data], ensure_ascii=False, sort_keys=True,
                                    separators=(",", ":"), allow_nan=False).encode()).hexdigest()
    await lock_bulk(session, user_id, request_id)
    old = await session.get(FoodBulkRequest, (user_id, request_id))
    if old is not None:
        if old.fingerprint == CANCELLED:
            raise HTTPException(410, "Запись отменена")
        if old.fingerprint != fingerprint:
            raise HTTPException(409, "Этот запрос уже сохранён с другим составом. Проверь дневник.")
        return None, {**old.receipt, "xp_awarded": 0}
    return BulkKey(request_id, fingerprint), None

async def commit_bulk(session: AsyncSession, user_id: int, key: BulkKey | None, logs: list[FoodLog],
                      day: date, meal_type: str, count_name: str, *, legacy_ids: bool = False) -> dict:
    """Rows, product mutations, receipt and reward commit together.

    Caller must run begin_bulk before creating or flushing any of the rows.
    """
    await session.flush()
    xp = await settle_meal_xp(session, user_id, day, meal_type, commit=False)
    receipt = {count_name: len(logs)}
    if key is not None or legacy_ids:
        receipt["ids"] = [log.id for log in logs]
    if key is not None:
        session.add(FoodBulkRequest(user_id=user_id, request_id=key.request_id,
                                    fingerprint=key.fingerprint, receipt=receipt))
    await session.commit()
    return {**receipt, "xp_awarded": xp}

async def cancel_bulk(session: AsyncSession, user_id: int, request_id: str) -> dict:
    """Cancel an owned action atomically, even if DELETE arrives before POST."""
    await lock_bulk(session, user_id, request_id)
    old = await session.get(FoodBulkRequest, (user_id, request_id))
    if old is None:
        session.add(FoodBulkRequest(user_id=user_id, request_id=request_id, fingerprint=CANCELLED, receipt={}))
    elif old.fingerprint != CANCELLED:
        ids = old.receipt.get("ids", [])
        rows = list(await session.scalars(select(FoodLog).where(
            FoodLog.user_id == user_id, FoodLog.id.in_(ids)).order_by(FoodLog.id).with_for_update()))
        affected = {(clock.local(row.logged_at).date(), row.meal_type) for row in rows}
        for row in rows:
            await session.delete(row)
        old.fingerprint, old.receipt = CANCELLED, {}
        await session.flush()
        for day, meal_type in sorted(affected):
            await settle_meal_xp(session, user_id, day, meal_type, commit=False)
    await session.commit()
    return {"ok": True}
