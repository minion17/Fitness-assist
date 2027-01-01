"""Shared request dependencies."""
from fastapi import Depends, Header, HTTPException, Request
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from backend.core import clock
from backend.core.config import settings
from backend.core.dev_auth import dev_user
from backend.core.telegram_auth import InitDataError, validate_init_data
from backend.database.db import AsyncSession, get_session
from backend.database.models import User, Visit


def authenticated_telegram_user(request: Request, authorization: str = Header(default=""), x_timezone: str = Header(default="")) -> dict:
    """Mini App sends `Authorization: tma <initData>`."""
    scheme, _, init_data = authorization.partition(" ")
    if scheme.lower() != "tma":
        raise HTTPException(401, "missing Telegram initData")
    try:
        dev = dev_user(init_data, request)
    except ValueError as e:
        raise HTTPException(401, f"dev sign-in refused: {e}")
    if dev:
        return {**dev, "tz": x_timezone}
    try:
        data = validate_init_data(init_data, settings.bot_token, settings.init_data_max_age)
    except InitDataError as e:
        raise HTTPException(401, f"invalid initData: {e}")
    if "user" not in data:
        raise HTTPException(401, "no user in initData")
    return {**data["user"], "tz": x_timezone}  # the phone's zone (unverified, only used if it is a real zone name)


async def require_current_consent(tg: dict, session: AsyncSession) -> None:
    from backend.api import legal

    if not legal.ready():
        return  # legacy/dev until operator publishes; REQUIRE_LEGAL_DOCUMENTS is the launch gate
    user = await session.scalar(select(User).where(User.telegram_id == tg["id"]))
    if user is None or not legal.agreed(user):
        raise HTTPException(403, "Требуется согласие с актуальными документами Nextly")


async def telegram_user(tg: dict = Depends(authenticated_telegram_user),
                        session: AsyncSession = Depends(get_session)) -> dict:
    """Default for personal APIs; auth/consent/export/deletion explicitly use raw verified identity."""
    await require_current_consent(tg, session)
    return tg


async def optional_telegram_user(request: Request, authorization: str = Header(default=""),
                                 session: AsyncSession = Depends(get_session)) -> dict | None:
    """Anonymous catalog remains public; authenticated requests may expose private entries."""
    if not authorization:
        return None
    tg = authenticated_telegram_user(request, authorization, "")
    await require_current_consent(tg, session)
    return tg


async def get_or_create_user(tg: dict, session: AsyncSession) -> User:
    user = await session.scalar(select(User).where(User.telegram_id == tg["id"]))
    if user is None:
        # Multiple initial requests can race before either sees the new account.
        # PostgreSQL waits for the conflicting insert; a fresh SELECT in READ
        # COMMITTED then sees the winner. Never overwrite its existing fields.
        await session.execute(insert(User).values(telegram_id=tg["id"]).on_conflict_do_nothing(
            index_elements=["telegram_id"]))
        user = await session.scalar(select(User).where(User.telegram_id == tg["id"]))
    user.username = tg.get("username")
    user.first_name = tg.get("first_name")
    user.language_code = tg.get("language_code")
    if clock.valid(tg.get("tz")):
        user.device_tz = tg["tz"]
    await session.flush()  # a new user needs its id for the visit
    from backend.api import legal
    if not legal.ready() or legal.agreed(user):
        await session.execute(insert(Visit).values(user_id=user.id, day=datetime.now(timezone.utc).date()).on_conflict_do_nothing())
    await session.commit()
    await session.refresh(user)
    clock.use_tz(user.device_tz)  # this request's "today" is the user's
    return user
