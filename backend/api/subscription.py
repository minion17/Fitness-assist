"""NEXTLY Pro entitlement. Billing integration is deliberately not simulated."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from backend.api.deps import get_or_create_user, telegram_user
from backend.database.db import AsyncSession, get_session
from backend.database.models import User
from backend.core.config import settings
from backend.core.alerts import admin_ids

router = APIRouter(prefix="/api/subscription")


def has_pro(user: User) -> bool:
    # Real team membership is configured on the server and Telegram authentication is verified.
    if user.telegram_id > 0 and user.telegram_id in admin_ids():
        return True
    # Local-only dev sign-in already enforces loopback, no tunnel and no real bot token.
    if settings.dev_auth and -1000 <= user.telegram_id <= -1:
        return True
    return user.pro_until is not None and user.pro_until > datetime.now(timezone.utc)


def require_pro(user: User, feature: str = "нового рациона") -> None:
    if not has_pro(user):
        raise HTTPException(403, f"Для {feature} нужна активная подписка Nextly Pro")


@router.get("")
async def subscription_status(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    return {
        "active": has_pro(user),
        "expires_at": user.pro_until.isoformat() if user.pro_until else None,
        "checkout_available": False,  # turn on only with a real, verified order/payment integration
    }
