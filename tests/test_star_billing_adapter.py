"""Use actual aiogram event schemas without a Bot instance or network."""
from datetime import datetime, timezone

import pytest
from aiogram.types import Message, PreCheckoutQuery

from backend.bot.star_billing import precheckout_fields, payment_fields, refund_fields
from backend.core.star_billing import BillingError


USER = {"id": 1234567, "is_bot": False, "first_name": "Test"}
CHAT = {"id": USER["id"], "type": "private"}
PAYLOAD = "nx_opaque"
PAYMENT = {
    "currency": "XTR", "total_amount": 170, "invoice_payload": PAYLOAD,
    "telegram_payment_charge_id": "charge",
}
NOW = datetime(2026, 12, 27, tzinfo=timezone.utc)
EXPECTED = {"payer_id": USER["id"], "currency": "XTR", "amount": 170, "payload": PAYLOAD}


def message(**fields):
    return Message.model_validate({
        "message_id": 1, "date": 1798329600, "chat": CHAT, "from": USER,
    } | fields)


def test_precheckout_event_fields_are_bound_to_actual_sender_and_query():
    q = PreCheckoutQuery.model_validate({
        "id": "q", "from": USER, "currency": "XTR", "total_amount": 170,
        "invoice_payload": PAYLOAD,
    })
    assert precheckout_fields(q) == EXPECTED | {"query_id": "q"}


def test_only_success_payment_event_can_be_mapped_to_capture():
    p = payment_fields(message(successful_payment={**PAYMENT, "provider_payment_charge_id": ""}))
    assert p == EXPECTED | {"charge_id": "charge", "is_recurring": False,
                            "subscription_expiration_date": None}
    with pytest.raises(BillingError):
        payment_fields(message(text="payment success"))
    with pytest.raises(BillingError):
        payment_fields(message(chat={"id": -20, "type": "group"},
                               successful_payment={**PAYMENT, "provider_payment_charge_id": ""}))
    with pytest.raises(BillingError):
        payment_fields(message(**{"from": {**USER, "id": USER["id"]+1}},
                               successful_payment={**PAYMENT, "provider_payment_charge_id": ""}))


def test_recurring_fields_are_not_discarded_by_adapter():
    p = payment_fields(message(successful_payment={**PAYMENT, "provider_payment_charge_id": "",
        "is_first_recurring": True, "subscription_expiration_date": int(NOW.timestamp())}))
    assert p["is_recurring"] and p["subscription_expiration_date"] == NOW


def test_refund_uses_provider_service_message_in_private_payer_chat():
    p = refund_fields(message(refunded_payment=PAYMENT))
    assert p == EXPECTED | {"charge_id": "charge"}
    with pytest.raises(BillingError):
        refund_fields(message(text="refunded"))
    with pytest.raises(BillingError):
        refund_fields(message(chat={"id": -20, "type": "group"}, refunded_payment=PAYMENT))
