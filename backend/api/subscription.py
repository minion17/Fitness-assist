"""NEXTLY Pro entitlement. Billing integration is deliberately not simulated."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from backend.api.deps import get_or_create_user, telegram_user
from backend.database.db import AsyncSession, get_session
from backend.database.models import User

router = APIRouter(prefix="/api/subscription")


def has_pro(user: User) -> bool:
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
