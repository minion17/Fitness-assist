"""Mapping helpers and test-only transport for authenticated Telegram bot updates.

These are deliberately not HTTP endpoints. Never apply them to client-supplied
JSON: the caller must obtain the objects directly from Telegram polling
or an authenticated webhook, and persist unmatched/retried events.
"""
from datetime import datetime, timezone

from aiogram.types import Message, PreCheckoutQuery

from backend.core.star_billing import BillingError


def precheckout_fields(query: PreCheckoutQuery) -> dict:
    if query.from_user.is_bot or query.shipping_option_id is not None or query.order_info is not None:
        raise BillingError("not a supported private digital payment")
    return dict(payer_id=query.from_user.id, payload=query.invoice_payload,
                currency=query.currency, amount=query.total_amount, query_id=query.id)


def payment_fields(message: Message) -> dict:
    payment = message.successful_payment
    sender = message.from_user
    if (payment is None or message.chat.type != "private" or sender is None
            or sender.is_bot or sender.id != message.chat.id or message.sender_chat
            or payment.shipping_option_id is not None or payment.order_info is not None):
        raise BillingError("not a supported private payment receipt")
    try:
        # Preserve unexpected renewal evidence so the domain service rejects it.
        expiration = (datetime.fromtimestamp(payment.subscription_expiration_date, tz=timezone.utc)
                      if payment.subscription_expiration_date is not None else None)
    except (ValueError, OverflowError, OSError):
        raise BillingError("invalid expiration") from None
    return dict(payer_id=sender.id, payload=payment.invoice_payload,
                currency=payment.currency, amount=payment.total_amount,
                charge_id=payment.telegram_payment_charge_id,
                is_recurring=bool(payment.is_recurring or payment.is_first_recurring),
                subscription_expiration_date=expiration)


def refund_fields(message: Message) -> dict:
    refunded = message.refunded_payment
    # For a provider service message we bind by the private payer chat. Refund
    # sender need not be the payer; the authenticated update source is essential.
    if refunded is None or message.chat.type != "private" or message.chat.id <= 0:
        raise BillingError("not a supported private refund receipt")
    return dict(payer_id=message.chat.id, payload=refunded.invoice_payload,
                currency=refunded.currency, amount=refunded.total_amount,
                charge_id=refunded.telegram_payment_charge_id)


# The transport is bound exclusively to Telegram's separate test environment.
import asyncio
import logging
from aiogram import Bot, F, Router
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.client.telegram import TelegramAPIServer
from aiogram.filters import Command
from aiogram.types import LabeledPrice, Update
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from backend.core import stars_transport as config
from backend.core.config import settings
from backend.database.db import SessionLocal
from backend.database.models import User, StarTestEvent
from backend.database.star_billing import StarBilling

log = logging.getLogger(__name__)
TEST_API = TelegramAPIServer(
    base="https://api.telegram.org/bot{token}/test/{method}",
    file="https://api.telegram.org/file/bot{token}/test/{path}",
    is_local=False,
)


def bot_session():
    if config.network_enabled():
        return AiohttpSession(proxy=settings.bot_proxy or None, api=TEST_API)
    return AiohttpSession(proxy=settings.bot_proxy) if settings.bot_proxy else None


def billing():
    return StarBilling(offers=config.offers(), checkout_enabled=config.checkout_enabled(),
                       eligible=config.eligible)


async def invoice_link(order):
    if not config.checkout_enabled():
        raise BillingError("checkout unavailable")
    session = bot_session()
    async with Bot(settings.bot_token, session=session).context() as bot:
        return await bot.create_invoice_link(
            title="NEXTLY PRO — тест", description=f"{order.days} дней, тестовый платёж без автопродления",
            payload=order.payload, currency="XTR", prices=[LabeledPrice(label="NEXTLY PRO TEST", amount=order.amount)],
        )


async def persist_event(update_id, kind, fields):
    # Keep enough normalized data to retry out-of-order/database failures, not raw Telegram messages.
    if not config.network_enabled():
        return
    async with SessionLocal.begin() as s:
        user_id = await s.scalar(select(User.id).where(User.telegram_id == fields["payer_id"]))
        values = {k: v for k, v in fields.items() if k != "payer_id"}
        values.setdefault("is_recurring", False)
        values.setdefault("subscription_expiration_date", None)
        await s.execute(insert(StarTestEvent).values(
            update_id=update_id, user_id=user_id, kind=kind, **values
        ).on_conflict_do_nothing(index_elements=["update_id"]))
        row = await s.get(StarTestEvent, update_id)
        if row.kind != kind or row.user_id != user_id or any(getattr(row, k) != v for k, v in values.items()):
            raise BillingError("conflicting update identity")
    return await replay_event(update_id)


async def replay_event(update_id):
    if not config.network_enabled():
        return False
    async with SessionLocal() as s:
        row = await s.get(StarTestEvent, update_id)
        if row is None:
            return False
        if row.processed_at:
            return True
        user = await s.get(User, row.user_id) if row.user_id else None
        if user is None:
            return False
        fields = dict(payer_id=user.telegram_id, payload=row.payload, currency=row.currency,
                      amount=row.amount, charge_id=row.charge_id, now=datetime.now(timezone.utc))
        kind = row.kind
        if kind == "payment":
            fields.update(is_recurring=row.is_recurring, subscription_expiration_date=row.subscription_expiration_date)
    try:
        if kind == "payment":
            await billing().confirm(**fields)
        elif kind == "refund":
            await billing().record_refund(**fields)
        else:
            return False
    except BillingError:
        # An unmatched/refund-before-capture event remains durable and pending.
        return False
    async with SessionLocal.begin() as s:
        row = await s.get(StarTestEvent, update_id)
        row.processed_at = datetime.now(timezone.utc)
    return True


async def retry_pending() -> None:
    if not config.network_enabled():
        return
    async with SessionLocal() as s:
        ids = (await s.scalars(select(StarTestEvent.update_id).where(
            StarTestEvent.processed_at.is_(None)
        ).order_by(StarTestEvent.received_at).limit(100))).all()
    for update_id in ids:
        await replay_event(update_id)


async def retry_forever() -> None:
    while True:
        try:
            await retry_pending()
        except Exception:
            log.warning("Stars test receipt reconciliation failed")
        await asyncio.sleep(60)


def build_router():
    router = Router(name="stars_payment")

    @router.pre_checkout_query()
    async def precheckout(query: PreCheckoutQuery, bot: Bot):
        approved = False
        try:
            if config.checkout_enabled():
                await asyncio.wait_for(billing().approve(**precheckout_fields(query),
                                                        now=datetime.now(timezone.utc)), timeout=3)
                approved = True
        except (BillingError, TimeoutError):
            pass
        except Exception:
            log.warning("Stars precheckout verification failed")
        # Always answer within Telegram's deadline; do not log identifiers.
        await bot.answer_pre_checkout_query(query.id, ok=approved,
            error_message=None if approved else "Оплата недоступна. Обновите приложение или обратитесь в поддержку.",
            request_timeout=4)

    @router.message(F.successful_payment)
    async def successful(message: Message, event_update: Update):
        if config.network_enabled():
            try:
                await persist_event(event_update.update_id, "payment", payment_fields(message))
            except BillingError:
                log.warning("Invalid Stars test payment update")

    @router.message(F.refunded_payment)
    async def refunded(message: Message, event_update: Update):
        if config.network_enabled():
            try:
                await persist_event(event_update.update_id, "refund", refund_fields(message))
            except BillingError:
                log.warning("Invalid Stars test refund update")

    @router.message(Command("paysupport"), F.chat.type == "private")
    async def support(message: Message):
        from backend.api import legal
        if legal.ready():
            await message.answer("По вопросам оплаты и возврата: " + settings.operator_email)
        else:
            await message.answer("Оплата пока недоступна.")

    return router
