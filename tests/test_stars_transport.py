"""Synthetic test-network flow, using real PostgreSQL and typed Telegram dispatcher.
All provider calls are mocked; no network or actual Stars."""
from datetime import datetime, timezone
from unittest.mock import AsyncMock

import pytest
from aiogram import Bot, Dispatcher
from aiogram.types import Update
from sqlalchemy import select, update

from backend.api import legal
from backend.bot import star_billing as transport
from backend.core import stars_transport as config
from backend.core.config import settings
from backend.database.db import SessionLocal
from backend.database.models import StarTestEvent, User
from conftest import new_user_headers


def test_flags_require_test_network_and_isolated_db(monkeypatch):
    monkeypatch.setattr(settings, "stars_test_checkout", True)
    with pytest.raises(RuntimeError):
        config.check_startup()
    monkeypatch.setattr(settings, "stars_test_network", True)
    monkeypatch.setattr(settings, "database_url", "postgresql+asyncpg://localhost/fitness")
    with pytest.raises(RuntimeError):
        config.check_startup()


def test_checkout_closed_by_default(client):
    headers = new_user_headers()
    client.post("/api/auth", headers=headers)
    assert client.get("/api/subscription", headers=headers).json()["checkout_available"] is False
    assert client.post("/api/subscription/checkout", headers=headers, json={"sku": "pro_30"}).status_code == 503


def test_real_dispatch_mocked_transport_and_refund_retry(client, monkeypatch):
    headers = new_user_headers()
    account = client.post("/api/auth", headers=headers).json()
    async def prepare():
        async with SessionLocal.begin() as s:
            user = await s.get(User, account["id"])
            user.consent_at = datetime.now(timezone.utc)
            user.consent_version = legal.VERSION
            return user.telegram_id
    payer = client.portal.call(prepare)
    for k, v in {
        "stars_test_network": True, "stars_test_checkout": True,
        "stars_test_users": str(payer), "stars_monthly_price": 170,
        "stars_yearly_price": 1000, "operator_name": "Test", "operator_address": "Test",
        "operator_email": "test@example.test", "hosting": "Test",
        "database_url": "postgresql+asyncpg://localhost/fitness_stars_test",
    }.items():
        monkeypatch.setattr(settings, k, v)
    mock = AsyncMock(return_value="https://t.me/$test")
    monkeypatch.setattr(transport, "invoice_link", mock)
    get = client.get("/api/subscription", headers=headers)
    assert get.json()["offers"][0] == {"sku": "pro_30", "stars": 170, "days": 30}
    assert client.post("/api/subscription/checkout", headers=headers, json={"sku": "pro_30", "price": 1}).status_code == 422
    result = client.post("/api/subscription/checkout", headers=headers, json={"sku": "pro_30"})
    assert result.status_code == 200, result.text
    assert result.json() == {"invoice_link": "https://t.me/$test", "test_mode": True}
    order = mock.await_args.args[0]
    assert order.amount == 170
    assert not client.get("/api/subscription", headers=headers).json()["active"]

    async def run():
        dp = Dispatcher()
        dp.include_router(transport.build_router())
        bot = Bot(settings.bot_token, session=transport.bot_session())
        assert "/test/" in bot.session.api.api_url(settings.bot_token, "getMe")
        monkeypatch.setattr(bot, "answer_pre_checkout_query", AsyncMock(return_value=True))
        user = {"id": payer, "is_bot": False, "first_name": "Test"}
        checkout = {"id": "q-" + order.payload, "from": user, "currency": "XTR",
                    "total_amount": 170, "invoice_payload": order.payload}
        await dp.feed_update(bot, Update.model_validate({"update_id": payer + 1, "pre_checkout_query": checkout | {"total_amount": 1}}))
        assert bot.answer_pre_checkout_query.await_args.kwargs["ok"] is False
        await dp.feed_update(bot, Update.model_validate({"update_id": payer + 2, "pre_checkout_query": checkout}))
        assert bot.answer_pre_checkout_query.await_args.kwargs["ok"] is True
        # Receipt processing remains enabled while new sales are stopped.
        monkeypatch.setattr(settings, "stars_test_checkout", False)
        payment = {"currency": "XTR", "total_amount": 170, "invoice_payload": order.payload,
                   "telegram_payment_charge_id": "charge-" + order.payload, "provider_payment_charge_id": ""}
        msg = {"message_id": 42, "date": 1798329600, "chat": {"id": payer, "type": "private"}, "from": user}
        refund_id = payer + 3
        refund = Update.model_validate({"update_id": refund_id, "message": msg | {"refunded_payment": payment}})
        capture = Update.model_validate({"update_id": payer + 4, "message": msg | {"successful_payment": payment}})
        await dp.feed_update(bot, refund)
        async with SessionLocal() as s:
            assert (await s.get(StarTestEvent, refund_id)).processed_at is None
        await dp.feed_update(bot, capture)
        await dp.feed_update(bot, capture)
        async with SessionLocal() as s:
            current = await s.get(User, account["id"])
            assert current.pro_until is not None
            until = current.pro_until
        await transport.retry_pending()
        await dp.feed_update(bot, capture)
        async with SessionLocal() as s:
            assert (await s.get(StarTestEvent, refund_id)).processed_at is not None
            assert (await s.get(User, account["id"])).pro_until is None
        await bot.session.close()
    client.portal.call(run)
    assert client.get("/api/subscription", headers=headers).json()["active"] is False


def test_invoice_serializes_one_server_priced_label_to_test_network(monkeypatch):
    from backend.core.star_billing import Order
    from datetime import timedelta
    import asyncio
    monkeypatch.setattr(config, "checkout_enabled", lambda: True)
    monkeypatch.setattr(config, "network_enabled", lambda: True)
    mock = AsyncMock(return_value="https://t.me/$test")
    monkeypatch.setattr(Bot, "create_invoice_link", mock)
    order = Order(payload="nx_test", payer_id=123, sku="pro_30", amount=170,
                  days=30, expires_at=datetime.now(timezone.utc)+timedelta(minutes=15))
    assert asyncio.run(transport.invoice_link(order)) == "https://t.me/$test"
    kwargs = mock.await_args.kwargs
    assert kwargs["payload"] == order.payload
    assert kwargs["currency"] == "XTR"
    assert len(kwargs["prices"]) == 1
    assert kwargs["prices"][0].amount == 170
    assert "provider_token" not in kwargs and "subscription_period" not in kwargs
