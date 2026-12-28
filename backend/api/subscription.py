"""NEXTLY Pro entitlement and dedicated Telegram test-network checkout."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from backend.api.deps import get_or_create_user, telegram_user
from backend.database.db import AsyncSession, get_session
from backend.database.models import User
from backend.core.config import settings
from backend.core.alerts import admin_ids
from backend.core import stars_transport
from backend.core.star_billing import BillingError
from backend.bot import star_billing as transport
from pydantic import BaseModel, ConfigDict
from typing import Literal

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
    available = stars_transport.eligible(user) and not has_pro(user)
    result = {
        "active": has_pro(user),
        "expires_at": user.pro_until.isoformat() if user.pro_until else None,
        "checkout_available": available,
    }

    if available:
        result.update(test_mode=True, offers=[
            {"sku": sku, "stars": amount, "days": days}
            for sku in ("pro_30", "pro_365")
            for amount, days in [stars_transport.offers().resolve(sku)]
        ])
    return result


class CheckoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sku: Literal["pro_30", "pro_365"]


@router.post("/checkout")
async def checkout(request: CheckoutRequest, tg: dict = Depends(telegram_user)):
    if not stars_transport.checkout_enabled():
        raise HTTPException(503, "Оплата недоступна")
    try:
        order = await transport.billing().open_order(tg["id"], request.sku, datetime.now(timezone.utc))
        link = await transport.invoice_link(order)
    except BillingError:
        raise HTTPException(409, "Заказ недоступен или уже ожидает подтверждения") from None
    except Exception:
        # Keep pending order for retry; never expose URLs/tokens/provider errors.
        raise HTTPException(503, "Не удалось открыть тестовый счёт. Попробуйте ещё раз.") from None
    return {"invoice_link": link, "test_mode": True}
