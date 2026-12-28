"""No Telegram calls: deterministic fixtures test all order transitions."""
from datetime import datetime, timedelta, timezone

import pytest

from backend.core.star_billing import (
    BillingError, Offers, Order, authorize, capture, cancel, refund,
)


NOW = datetime(2026, 12, 27, 12, tzinfo=timezone.utc)
PAYER = 7654321
PAYLOAD = "nextly_" + "a" * 32


def order():
    return Order(payload=PAYLOAD, payer_id=PAYER, sku="pro_30", amount=170,
                 days=30, expires_at=NOW + timedelta(minutes=15))


def approved():
    return authorize(order(), payer_id=PAYER, payload=PAYLOAD, currency="XTR",
                     amount=170, query_id="precheckout-1", now=NOW)


def paid(o=None, existing_until=None, now=NOW + timedelta(minutes=2)):
    return capture(o or approved(), payer_id=PAYER, payload=PAYLOAD, currency="XTR",
                   amount=170, charge_id="charge-1", now=now,
                   existing_until=existing_until)


def test_offers_default_unavailable_and_prices_only_from_trusted_catalog():
    with pytest.raises(BillingError):
        Offers().resolve("pro_30")
    with pytest.raises(BillingError):
        Offers(monthly_stars=100).resolve("arbitrary")
    with pytest.raises(BillingError):
        Offers(monthly_stars=True).resolve("pro_30")
    assert Offers(monthly_stars=170, yearly_stars=1000).resolve("pro_30") == (170, 30)
    assert Offers(monthly_stars=170, yearly_stars=1000).resolve("pro_365") == (1000, 365)


@pytest.mark.parametrize("bad", [
    {"payer_id": PAYER + 1}, {"payload": "unknown"}, {"currency": "USD"},
    {"amount": 169}, {"amount": 170.0}, {"query_id": ""}, {"query_id": "x"*257},
    {"now": NOW + timedelta(minutes=15)},
])
def test_precheckout_does_not_authorize_invalid_event(bad):
    kwargs = dict(payer_id=PAYER, payload=PAYLOAD, currency="XTR", amount=170,
                  query_id="precheckout-1", now=NOW)
    with pytest.raises(BillingError):
        authorize(order(), **(kwargs | bad))


def test_precheckout_is_idempotent_only_for_same_query_and_does_not_grant_pro():
    first = approved()
    assert first.precheckout_id == "precheckout-1"
    assert first.charge_id is None and first.grant_until is None
    identical = authorize(first, payer_id=PAYER, payload=PAYLOAD, currency="XTR",
                          amount=170, query_id="precheckout-1", now=NOW)
    assert identical == first
    with pytest.raises(BillingError):
        authorize(first, payer_id=PAYER, payload=PAYLOAD, currency="XTR",
                  amount=170, query_id="precheckout-2", now=NOW)


@pytest.mark.parametrize("bad", [
    {"payer_id": PAYER+1}, {"payload": "unknown"}, {"currency": "RUB"},
    {"amount": 171}, {"amount": 170.0}, {"charge_id": ""},
    {"is_recurring": True}, {"subscription_expiration_date": NOW},
])
def test_capture_rejects_mismatched_and_recurring_updates(bad):
    kwargs = dict(payer_id=PAYER, payload=PAYLOAD, currency="XTR", amount=170,
                  charge_id="charge-1", now=NOW, existing_until=None)
    with pytest.raises(BillingError):
        capture(approved(), **(kwargs | bad))


def test_capture_only_after_approval_and_never_extends_twice():
    with pytest.raises(BillingError):
        paid(order())
    # Telegram may deliver the successful_payment update after the invoice expired.
    later = NOW + timedelta(hours=2)
    result, until = paid(now=later)
    assert until == later + timedelta(days=30)
    assert result.grant_until == until and result.charge_id == "charge-1"
    replay, same_until = paid(result, existing_until=until, now=later+timedelta(days=5))
    assert replay == result and same_until == until
    with pytest.raises(BillingError):
        capture(result, payer_id=PAYER, payload=PAYLOAD, currency="XTR",
                amount=170, charge_id="different-charge", now=later, existing_until=until)


def test_other_grants_are_neither_erased_nor_replayed():
    old = NOW + timedelta(days=10)
    result, until = paid(existing_until=old)
    assert until == old + timedelta(days=30)
    manual_extension = until + timedelta(days=100)
    replay, new_until = paid(result, existing_until=manual_extension)
    assert replay == result and new_until == manual_extension


def test_cancel_is_safe_only_before_precheckout():
    stopped = cancel(order(), now=NOW)
    assert cancel(stopped, now=NOW + timedelta(seconds=1)) == stopped
    with pytest.raises(BillingError):
        paid(stopped)
    with pytest.raises(BillingError):
        authorize(stopped, payer_id=PAYER, payload=PAYLOAD, currency="XTR",
                  amount=170, query_id="checkout", now=NOW)
    with pytest.raises(BillingError):
        cancel(approved(), now=NOW)


def test_refund_matches_exact_original_payment_and_restores_previous_grant():
    previous = NOW + timedelta(days=3)
    result, until = paid(existing_until=previous)
    refunded, restored = refund(result, payer_id=PAYER, payload=PAYLOAD,
        currency="XTR", amount=170, charge_id="charge-1", now=NOW + timedelta(days=1),
        existing_until=until)
    assert restored == previous
    assert refunded.refunded_at is not None
    # Delayed redelivery of payment confirmation cannot reactivate refunded access.
    replay, unchanged = paid(refunded, existing_until=restored)
    assert unchanged == previous and replay == refunded
    _, restored_twice = refund(refunded, payer_id=PAYER, payload=PAYLOAD,
        currency="XTR", amount=170, charge_id="charge-1", now=NOW+timedelta(days=2),
        existing_until=previous)
    assert restored_twice == previous


@pytest.mark.parametrize("bad", [
    {"payer_id": PAYER+1}, {"payload": "unknown"}, {"currency": "USD"},
    {"amount": 160}, {"charge_id": "different-charge"},
])
def test_refund_cannot_revoke_unrelated_payment(bad):
    result, until = paid()
    kwargs = dict(payer_id=PAYER, payload=PAYLOAD, currency="XTR", amount=170,
                  charge_id="charge-1", now=NOW + timedelta(days=1), existing_until=until)
    with pytest.raises(BillingError):
        refund(result, **(kwargs | bad))


def test_refund_after_newer_grant_preserves_newer_grant_and_flags_reconcile():
    result, until = paid()
    newer = until + timedelta(days=100)
    updated, remains = refund(result, payer_id=PAYER, payload=PAYLOAD,
        currency="XTR", amount=170, charge_id="charge-1", now=NOW + timedelta(days=1),
        existing_until=newer)
    assert remains == newer
    assert updated.reconcile_required
