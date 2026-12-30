"""Transactional internal service for NEXTLY Stars receipts.

New sales fail closed by default. The test adapter binds the payer to verified
Telegram sender data and persists normalized receipts before processing.
No network calls occur in this layer.
"""
from datetime import datetime, timedelta
from secrets import token_urlsafe
from typing import Callable

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError

from backend.core.star_billing import (
    BillingError, Offers, Order, authorize, capture, cancel, refund,
)
from backend.database.db import SessionLocal, AsyncSession
from backend.database.models import StarOrder, User


_STATE_COLUMNS = ("precheckout_id", "charge_id", "granted_at", "grant_until",
                  "previous_until", "refunded_at", "canceled_at", "reconcile_required")


def _to_order(row: StarOrder, telegram_id: int) -> Order:
    return Order(payload=row.payload, payer_id=telegram_id, sku=row.sku,
                 amount=row.amount, days=row.days, expires_at=row.expires_at,
                 **{key: getattr(row, key) for key in _STATE_COLUMNS})


def _store(row: StarOrder, order: Order):
    for key in _STATE_COLUMNS:
        setattr(row, key, getattr(order, key))


async def _locked_user(s: AsyncSession, payer_id: int) -> User:
    if type(payer_id) is not int or payer_id <= 0:
        raise BillingError("payer unavailable")
    user = await s.scalar(select(User).where(User.telegram_id == payer_id).with_for_update())
    if user is None:
        raise BillingError("payer unavailable")
    return user


async def _locked_order(s: AsyncSession, user: User, payload: str) -> StarOrder:
    if not isinstance(payload, str) or not 1 <= len(payload) <= 64:
        raise BillingError("order unavailable")
    # Consistent lock order: user first (same as account deletion), then receipt.
    row = await s.scalar(select(StarOrder).where(
        StarOrder.user_id == user.id, StarOrder.payload == payload
    ).with_for_update())
    if row is None:
        raise BillingError("order unavailable")
    return row


class StarBilling:
    def __init__(self, *, offers: Offers = Offers(), checkout_enabled: bool = False,
                 eligible: Callable[[User], bool] | None = None):
        self.offers = offers
        self.checkout_enabled = checkout_enabled
        self.eligible = eligible

    def _check_open(self):
        if not self.checkout_enabled:
            raise BillingError("checkout unavailable")

    async def open_order(self, payer_id: int, sku: str, now: datetime) -> Order:
        """Create/reuse one server-priced invoice, never a client-priced order."""
        self._check_open()
        amount, days = self.offers.resolve(sku)
        try:
            async with SessionLocal.begin() as s:
                user = await _locked_user(s, payer_id)
                if self.eligible is not None and not self.eligible(user):
                    raise BillingError("checkout unavailable")
                if user.pro_until and user.pro_until > now:
                    raise BillingError("access already active")
                pending = await s.scalar(select(StarOrder).where(
                    StarOrder.user_id == user.id, StarOrder.charge_id.is_(None),
                    StarOrder.canceled_at.is_(None),
                    or_(StarOrder.precheckout_id.is_not(None), StarOrder.expires_at > now),
                ).with_for_update())
                if pending is not None:
                    if (pending.precheckout_id is None and pending.sku == sku
                            and pending.amount == amount and pending.days == days):
                        return _to_order(pending, payer_id)
                    raise BillingError("another order must be canceled or reconciled")
                row = StarOrder(payload="nx_" + token_urlsafe(24), user_id=user.id,
                                sku=sku, amount=amount, days=days,
                                expires_at=now+timedelta(minutes=15))
                s.add(row)
                await s.flush()
                return _to_order(row, payer_id)
        except IntegrityError:
            raise BillingError("order conflict") from None

    async def lookup(self, payer_id: int, payload: str) -> Order:
        """Server-owned return status. A UI result never supplies entitlement."""
        async with SessionLocal.begin() as s:
            user = await _locked_user(s, payer_id)
            return _to_order(await _locked_order(s, user, payload), payer_id)

    async def cancel_order(self, payer_id: int, payload: str, now: datetime) -> Order:
        async with SessionLocal.begin() as s:
            user = await _locked_user(s, payer_id)
            row = await _locked_order(s, user, payload)
            result = cancel(_to_order(row, payer_id), now=now)
            _store(row, result)
            return result

    async def approve(self, *, payer_id: int, payload: str, currency: str,
                      amount: int, query_id: str, now: datetime) -> Order:
        self._check_open()
        try:
            async with SessionLocal.begin() as s:
                user = await _locked_user(s, payer_id)
                if self.eligible is not None and not self.eligible(user):
                    raise BillingError("checkout unavailable")
                row = await _locked_order(s, user, payload)
                if (row.precheckout_id is None and user.pro_until
                        and user.pro_until > now):
                    raise BillingError("access already active")
                result = authorize(_to_order(row, payer_id), payer_id=payer_id,
                                   payload=payload, currency=currency, amount=amount,
                                   query_id=query_id, now=now)
                _store(row, result)
                return result
        except IntegrityError:
            raise BillingError("checkout identifier conflict") from None

    async def confirm(self, *, payer_id: int, payload: str, currency: str,
                      amount: int, charge_id: str, now: datetime,
                      is_recurring: bool = False,
                      subscription_expiration_date: datetime | None = None) -> Order:
        # Process receipts even when new sales are switched off.
        try:
            async with SessionLocal.begin() as s:
                user = await _locked_user(s, payer_id)
                row = await _locked_order(s, user, payload)
                result, until = capture(
                    _to_order(row, payer_id), payer_id=payer_id, payload=payload,
                    currency=currency, amount=amount, charge_id=charge_id, now=now,
                    existing_until=user.pro_until, is_recurring=is_recurring,
                    subscription_expiration_date=subscription_expiration_date)
                _store(row, result)
                user.pro_until = until
                return result
        except IntegrityError:
            # Receipt IDs are globally unique; rolling back also rolls back the entitlement.
            raise BillingError("payment identifier conflict") from None

    async def record_refund(self, *, payer_id: int, payload: str, currency: str,
                            amount: int, charge_id: str, now: datetime) -> Order:
        """Record a fully refunded payment only after an authoritative provider event.

        This does not initiate a refund or expose an endpoint to do so.
        """
        async with SessionLocal.begin() as s:
            user = await _locked_user(s, payer_id)
            row = await _locked_order(s, user, payload)
            result, until = refund(
                _to_order(row, payer_id), payer_id=payer_id, payload=payload,
                currency=currency, amount=amount, charge_id=charge_id, now=now,
                existing_until=user.pro_until)
            _store(row, result)
            user.pro_until = until
            return result
