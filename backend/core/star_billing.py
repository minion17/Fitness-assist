"""Pure transitions for prepaid NEXTLY Pro purchases in Telegram Stars.

No network calls, prices, user-facing checkout, or recurring billing here.
Call only from an authenticated Telegram bot update or a server-owned checkout.
A unique, durable receipt plus a single DB transaction must accompany capture.
"""
from dataclasses import dataclass, replace
from datetime import datetime, timedelta


class BillingError(ValueError):
    """The event cannot be accepted automatically; do not grant/revoke access."""


@dataclass(frozen=True)
class Offers:
    """Zero means unavailable; prices must come from the server/operator."""

    monthly_stars: int = 0
    yearly_stars: int = 0

    def resolve(self, sku: str) -> tuple[int, int]:
        offers = {"pro_30": (self.monthly_stars, 30), "pro_365": (self.yearly_stars, 365)}
        amount, days = offers.get(sku, (0, 0))
        if type(amount) is not int or not 1 <= amount <= 2_147_483_647:
            raise BillingError("offer unavailable")
        return amount, days


@dataclass(frozen=True)
class Order:
    payload: str
    payer_id: int
    sku: str
    amount: int
    days: int
    expires_at: datetime
    precheckout_id: str | None = None
    charge_id: str | None = None
    granted_at: datetime | None = None
    grant_until: datetime | None = None
    previous_until: datetime | None = None
    refunded_at: datetime | None = None
    canceled_at: datetime | None = None
    reconcile_required: bool = False


def _match(order: Order, payer_id: int, payload: str, currency: str, amount: int) -> None:
    if (type(payer_id) is not int or payer_id <= 0 or payer_id != order.payer_id
            or payload != order.payload or currency != "XTR"
            or type(amount) is not int or amount != order.amount):
        raise BillingError("payment details do not match an order")


def _event_id(value: str) -> None:
    if not isinstance(value, str) or not value.strip() or len(value) > 256:
        raise BillingError("invalid event identifier")


def authorize(order: Order, *, payer_id: int, payload: str, currency: str, amount: int,
              query_id: str, now: datetime) -> Order:
    _match(order, payer_id, payload, currency, amount)
    _event_id(query_id)
    if order.canceled_at or order.charge_id or order.refunded_at:
        raise BillingError("order is no longer payable")
    if order.precheckout_id == query_id:
        return order
    if order.precheckout_id or now >= order.expires_at:
        raise BillingError("order expired or already approved")
    return replace(order, precheckout_id=query_id)


def capture(order: Order, *, payer_id: int, payload: str, currency: str, amount: int,
            charge_id: str, now: datetime, existing_until: datetime | None,
            is_recurring: bool = False, subscription_expiration_date: datetime | None = None
            ) -> tuple[Order, datetime | None]:
    _match(order, payer_id, payload, currency, amount)
    _event_id(charge_id)
    if is_recurring or subscription_expiration_date is not None:
        raise BillingError("only one-time prepaid purchases supported")
    if order.charge_id == charge_id:
        # Even a duplicate received after a refund must not restore access.
        return order, existing_until
    if order.charge_id or order.canceled_at or not order.precheckout_id:
        raise BillingError("payment cannot be associated with an approved order")
    # Use the time of granting service, not an expired invoice or an untrusted client clock.
    base = max(now, existing_until) if existing_until else now
    until = base + timedelta(days=order.days)
    return replace(order, charge_id=charge_id, granted_at=now,
                   previous_until=existing_until, grant_until=until), until


def cancel(order: Order, *, now: datetime) -> Order:
    if order.canceled_at:
        return order
    if order.precheckout_id or order.charge_id:
        # The provider might still settle this invoice. Reconcile before another sale.
        raise BillingError("approved order requires reconciliation")
    return replace(order, canceled_at=now)


def refund(order: Order, *, payer_id: int, payload: str, currency: str, amount: int,
           charge_id: str, now: datetime, existing_until: datetime | None
           ) -> tuple[Order, datetime | None]:
    _match(order, payer_id, payload, currency, amount)
    _event_id(charge_id)
    if order.charge_id != charge_id or not order.grant_until:
        raise BillingError("refund cannot be associated with a captured payment")
    if order.refunded_at:
        return order, existing_until
    # Match the exact entitlement this receipt created; never shorten an unrelated grant.
    if existing_until == order.grant_until:
        return replace(order, refunded_at=now), order.previous_until
    # No active entitlement is caused by an older expired receipt, but a conflicting
    # active grant requires manual reconciliation rather than blind subtraction.
    conflict = (existing_until is not None and existing_until > now
                and order.grant_until > now)
    return replace(order, refunded_at=now, reconcile_required=conflict), existing_until
