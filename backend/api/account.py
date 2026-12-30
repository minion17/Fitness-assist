"""Consent to data processing (152-ФЗ) and deleting the account with all its data."""
import time
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, StrictBool
from sqlalchemy import delete, select, update

from backend.api import legal
from backend.api.deps import authenticated_telegram_user, get_or_create_user, telegram_user
from backend.core import clock
from backend.core.config import settings
from backend.database.db import AsyncSession, get_session
from backend.database.models import ChatCleanup, ChatKeyboard, ClientIntake, DayCard, FoodLog, HealthDiaryRecord, MealPreferences, Outbox, Profile, Program, SavedMealPlan, User, WorkoutLog

router = APIRouter(prefix="/api")


class ConsentIn(BaseModel):
    health: bool  # the separate, optional consent to allergies and injuries
    ai: bool | None = None  # the separate, optional one to a foreign AI; None = as it was
    documents_version: str | None = Field(default=None, max_length=32)
    terms: StrictBool | None = None
    main: StrictBool | None = None


@router.post("/consent")
async def consent(body: ConsentIn, tg: dict = Depends(authenticated_telegram_user), session: AsyncSession = Depends(get_session)):
    """Give consent, or change the health part later. Taking the health consent back erases those answers."""
    if body.ai is True and not legal.ready():
        raise HTTPException(503, "Документы передачи данных сервису ИИ ещё не опубликованы")
    user = await get_or_create_user(tg, session)
    user = await session.scalar(select(User).where(User.id == user.id).with_for_update().execution_options(populate_existing=True))
    now = clock.now()
    needs_consent = not legal.agreed(user)
    if needs_consent:
        version = legal.version()
        if legal.ready() and (body.documents_version != version or body.terms is not True or body.main is not True):
            raise HTTPException(409, "Соглашение и согласие необходимо подтвердить по актуальным документам. Обнови приложение.")
        legal.note(session, user, "terms", True, version)
        legal.note(session, user, "main", True, version)
        user.consent_at, user.consent_version = now, version
    if body.health != (user.health_consent_at is not None) or (needs_consent and body.health):
        legal.note(session, user, "health", body.health, legal.version())
    user.health_consent_at = (now if needs_consent else user.health_consent_at or now) if body.health else None
    ai_choice = body.ai if body.ai is not None else (False if needs_consent else None)
    if ai_choice is not None:
        if ai_choice != (user.ai_consent_at is not None) or (needs_consent and ai_choice):
            legal.note(session, user, "ai", ai_choice, legal.version())
        user.ai_consent_at = (now if needs_consent else user.ai_consent_at or now) if ai_choice else None
    if not body.health:
        await erase_health(session, user.id)
    await session.commit()
    return {"consent": True, "health_consent": body.health, "ai_consent": legal.ai_agreed(user)}



async def erase_health(session: AsyncSession, user_id: int) -> None:
    await session.execute(update(Profile).where(Profile.user_id == user_id).values(allergies=None, injury=None))
    await session.execute(delete(SavedMealPlan).where(SavedMealPlan.user_id == user_id))
    await session.execute(delete(ClientIntake).where(ClientIntake.user_id == user_id))
    await session.execute(delete(HealthDiaryRecord).where(HealthDiaryRecord.user_id == user_id))
    await session.execute(update(MealPreferences).where(MealPreferences.user_id == user_id).values(allergies=""))


@router.delete("/consent/{kind}", status_code=204)
async def withdraw_optional_consent(kind: Literal["ai", "health"],
                                    tg: dict = Depends(authenticated_telegram_user),
                                    session: AsyncSession = Depends(get_session)):
    """Withdrawal is allowed independently of agreeing to new main documents."""
    user = await session.scalar(select(User).where(User.telegram_id == tg["id"]).with_for_update())
    if user:
        if kind == "ai":
            if user.ai_consent_at:
                legal.note(session, user, "ai", False)
            user.ai_consent_at = None
        else:
            if user.health_consent_at:
                legal.note(session, user, "health", False)
            user.health_consent_at = None
            await erase_health(session, user.id)
        await session.commit()
    return Response(status_code=204)


async def delete_account(session: AsyncSession, telegram_id: int) -> bool:
    """Everything of the user goes with the row (ON DELETE CASCADE); backups age out in 14 days. False if none."""
    uid = await session.scalar(select(User.id).where(User.telegram_id == telegram_id).with_for_update())
    if uid is None:
        await session.commit()
        _photos.pop(telegram_id, None)
        return False
    # Personal exercises and foods have restrictive references from program exercises, workout sets and
    # diary items. Cascading from the user alone can delete those catalog rows before their own references.
    # Delete the owner's dependent objects first; never delete shared or other accounts' records.
    await session.execute(delete(WorkoutLog).where(WorkoutLog.user_id == uid))
    await session.execute(delete(Program).where(Program.owner_user_id == uid))
    await session.execute(delete(FoodLog).where(FoodLog.user_id == uid))
    await session.execute(delete(User).where(User.id == uid))
    await session.execute(delete(Outbox).where(Outbox.telegram_id == telegram_id))  # these know the chat, not the account
    for chat in (DayCard, ChatKeyboard, ChatCleanup):
        await session.execute(delete(chat).where(chat.chat_id == telegram_id))
    await session.commit()
    _photos.pop(telegram_id, None)
    from backend.api.week_poster import forget_week_posters
    forget_week_posters(uid)
    return True


@router.delete("/account", status_code=204)
async def delete_me(tg: dict = Depends(authenticated_telegram_user), session: AsyncSession = Depends(get_session)):
    await delete_account(session, tg["id"])
    return Response(status_code=204)



# ---- the user's Telegram avatar: the Mini App rarely gets photo_url, so the bot fetches it (respects their privacy settings) ----
PHOTO_TTL = 6 * 3600
_photos: dict[int, tuple[float, bytes | None]] = {}  # shortcut: per-process cache, fine for one server; cap below keeps it small


async def fetch_photo(user_id: int) -> bytes | None:
    api = f"https://api.telegram.org/bot{settings.bot_token}"
    async with httpx.AsyncClient(timeout=10) as c:
        photos = (await c.get(f"{api}/getUserProfilePhotos", params={"user_id": user_id, "limit": 1})).json().get("result", {}).get("photos", [])
        if not photos:
            return None
        sizes = photos[0]
        size = next((s for s in sizes if s.get("width", 0) >= 300), sizes[-1])  # ~320 px: sharp at 64 px on a 3x screen
        path = (await c.get(f"{api}/getFile", params={"file_id": size["file_id"]})).json()["result"]["file_path"]
        r = await c.get(f"https://api.telegram.org/file/bot{settings.bot_token}/{path}")
        r.raise_for_status()
        return r.content


@router.get("/me/photo")
async def my_photo(tg: dict = Depends(telegram_user)):
    uid = int(tg["id"])
    if uid < 0 or not settings.bot_token:
        raise HTTPException(404, "Нет фото профиля")  # local synthetic user cannot query Telegram
    hit = _photos.get(uid)
    if not hit or time.time() - hit[0] > PHOTO_TTL:
        try:
            img = await fetch_photo(uid)
        except (httpx.HTTPError, KeyError, ValueError):
            img = hit[1] if hit else None  # Telegram unreachable: keep the old one, try again later
        if len(_photos) > 5000:
            _photos.clear()
        hit = (time.time(), img)
        _photos[uid] = hit
    if not hit[1]:
        raise HTTPException(404, "Нет фото профиля")
    return Response(hit[1], media_type="image/jpeg", headers={"Cache-Control": "private, max-age=21600"})
