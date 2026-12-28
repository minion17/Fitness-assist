"""Transactional billing checks against the existing PostgreSQL test database.

Only synthetic Telegram events; no payment transport.
"""
import asyncio
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from backend.core.star_billing import BillingError, Offers
from backend.database.db import SessionLocal
from backend.database.models import User, StarOrder
from backend.database.star_billing import StarBilling
from conftest import new_user_headers


NOW = datetime(2026, 12, 27, 15, tzinfo=timezone.utc)


def service(enabled=True):
    return StarBilling(offers=Offers(monthly_stars=170, yearly_stars=1000),
                       checkout_enabled=enabled)


def payer(client):
    """Use a signed synthetic Telegram user, not a bypass for real accounts."""
    headers = new_user_headers()
    data = client.post("/api/auth", headers=headers).json()
    async def lookup():
        async with SessionLocal() as s:
            return await s.get(User, data["id"])
    user = client.portal.call(lookup)
    return user.telegram_id, headers


def event(order, **kw):
    return dict(payer_id=order.payer_id, payload=order.payload, currency="XTR",
                amount=order.amount) | kw


def test_new_checkout_disabled_by_default(client):
    uid, headers = payer(client)
    assert client.get("/api/subscription", headers=headers).json()["checkout_available"] is False
    with pytest.raises(BillingError):
        client.portal.call(service(False).open_order, uid, "pro_30", NOW)


def test_open_and_capture_are_atomic_and_idempotent_under_concurrent_delivery(client):
    uid, headers = payer(client)
    billing = service()

    async def run():
        first, second = await asyncio.gather(
            billing.open_order(uid, "pro_30", NOW),
            billing.open_order(uid, "pro_30", NOW),
        )
        assert first.payload == second.payload
        await billing.approve(**event(first, query_id="q_" + first.payload, now=NOW))
        before = await billing.lookup(uid, first.payload)
        assert before.grant_until is None
        with pytest.raises(BillingError):
            await billing.open_order(uid, "pro_365", NOW+timedelta(days=1))
        now = NOW+timedelta(hours=1)
        result = await asyncio.gather(*[
            billing.confirm(**event(first, charge_id="c_" + first.payload, now=now))
            for _ in range(5)
        ])
        assert all(r.grant_until == now+timedelta(days=30) for r in result)
        async with SessionLocal() as s:
            u = await s.scalar(select(User).where(User.telegram_id == uid))
            rows = (await s.scalars(select(StarOrder).where(StarOrder.user_id == u.id))).all()
            assert len(rows) == 1
            assert u.pro_until == now+timedelta(days=30)
        return first

    first = client.portal.call(run)
    assert client.get("/api/subscription", headers=headers).json()["expires_at"] == (
        first.expires_at - timedelta(minutes=15) + timedelta(hours=1, days=30)).isoformat()


def test_other_account_cannot_read_or_claim_charge_and_charge_cannot_cross_orders(client):
    uid, _ = payer(client)
    other, _ = payer(client)
    billing = service()

    async def run():
        a = await billing.open_order(uid, "pro_30", NOW)
        b = await billing.open_order(other, "pro_30", NOW)
        with pytest.raises(BillingError):
            await billing.lookup(other, a.payload)
        with pytest.raises(BillingError):
            await billing.approve(**event(a, payer_id=other, query_id="bad", now=NOW))
        for o in (a, b):
            await billing.approve(**event(o, query_id="q_" + o.payload, now=NOW))
        charge = "c_" + a.payload
        # Both rows are bound to different users but a global receipt is unique.
        results = await asyncio.gather(
            billing.confirm(**event(a, charge_id=charge, now=NOW)),
            billing.confirm(**event(b, charge_id=charge, now=NOW)),
            return_exceptions=True,
        )
        assert sum(isinstance(x, BillingError) for x in results) == 1
        async with SessionLocal() as s:
            users = (await s.scalars(select(User).where(User.telegram_id.in_([uid, other])))).all()
            assert sum(u.pro_until is not None for u in users) == 1
            rows = (await s.scalars(select(StarOrder).where(StarOrder.charge_id == charge))).all()
            assert len(rows) == 1

    client.portal.call(run)


def test_cancel_expired_and_refund_even_after_checkout_disabled(client):
    uid, _ = payer(client)
    billing = service()
    off = service(False)

    async def run():
        expired = await billing.open_order(uid, "pro_30", NOW)
        later = NOW+timedelta(minutes=16)
        with pytest.raises(BillingError):
            await billing.approve(**event(expired, query_id="q_" + expired.payload, now=later))
        old = await billing.open_order(uid, "pro_365", later)
        assert old.payload != expired.payload
        await billing.cancel_order(uid, old.payload, later)
        final = await billing.open_order(uid, "pro_30", later)
        await billing.approve(**event(final, query_id="q_" + final.payload, now=later))
        with pytest.raises(BillingError):
            await billing.cancel_order(uid, final.payload, later)
        # Disabling new sales must not strand a captured payment or refund.
        charge = "c_" + final.payload
        captured = await off.confirm(**event(final, charge_id=charge, now=later))
        assert captured.grant_until == later+timedelta(days=30)
        await off.record_refund(**event(final, charge_id=charge, now=later))
        await off.confirm(**event(final, charge_id=charge, now=later))
        async with SessionLocal() as s:
            u = await s.scalar(select(User).where(User.telegram_id == uid))
            assert u.pro_until is None
        assert (await off.lookup(uid, final.payload)).refunded_at == later

    client.portal.call(run)


def test_account_deletion_detaches_receipt_and_recreated_account_cannot_replay(client):
    uid, headers = payer(client)
    billing = service()

    async def first_payment():
        a = await billing.open_order(uid, "pro_30", NOW)
        await billing.approve(**event(a, query_id="q_" + a.payload, now=NOW))
        await billing.confirm(**event(a, charge_id="c_" + a.payload, now=NOW))
        return a

    order = client.portal.call(first_payment)
    assert client.delete("/api/account", headers=headers).status_code == 204
    assert client.post("/api/auth", headers=headers).status_code == 200

    async def verify():
        async with SessionLocal() as s:
            row = await s.get(StarOrder, order.payload)
            assert row.user_id is None and row.charge_id == "c_" + order.payload
        with pytest.raises(BillingError):
            await billing.confirm(**event(order, charge_id="c_" + order.payload, now=NOW))
        fresh = await billing.open_order(uid, "pro_30", NOW)
        await billing.approve(**event(fresh, query_id="q_" + fresh.payload, now=NOW))
        with pytest.raises(BillingError):
            await billing.confirm(**event(fresh, charge_id="c_" + order.payload, now=NOW))
        async with SessionLocal() as s:
            u = await s.scalar(select(User).where(User.telegram_id == uid))
            assert u.pro_until is None

    client.portal.call(verify)


def test_duplicate_precheckout_identifier_cannot_approve_two_orders(client):
    uid, _ = payer(client)
    other, _ = payer(client)
    billing = service()

    async def run():
        a = await billing.open_order(uid, "pro_30", NOW)
        b = await billing.open_order(other, "pro_30", NOW)
        query = "q_" + a.payload
        await billing.approve(**event(a, query_id=query, now=NOW))
        with pytest.raises(BillingError):
            await billing.approve(**event(b, query_id=query, now=NOW))
        assert (await billing.lookup(other, b.payload)).precheckout_id is None
        with pytest.raises(BillingError):
            await billing.confirm(**event(b, charge_id="c_" + b.payload, now=NOW))

    client.portal.call(run)
