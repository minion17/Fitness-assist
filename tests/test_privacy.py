"""Personal data: health fields are unreadable in the database, documents and consents, what leaves the service and what stays after deletion."""
import json
import random
from types import SimpleNamespace

import pytest
from sqlalchemy import select, text

from backend.core.config import settings
from tests.conftest import make_init_data
from tests.test_backend import PROFILE, USER, FakeCall, FakeMsg, buttons_of

OPERATOR = {"operator_name": "ИП <Тест>", "operator_address": "г. Екатеринбург", "operator_email": "data@example.test", "hosting": "ООО «Хостинг», Россия"}


def someone(client, health=False):
    tg_id = random.randint(3 * 10**9, 4 * 10**9)
    h = {"Authorization": f"tma {make_init_data({**USER, 'id': tg_id})}"}
    client.post("/api/consent", headers=h, json={"health": health})
    client.put("/api/profile", headers=h, json={**PROFILE, "allergies": ["nuts"], "injury": "knees"})
    return tg_id, h


def query(client, sql, **kw):
    from backend.database.db import SessionLocal

    async def run():
        async with SessionLocal() as s:
            r = await s.execute(text(sql), kw)
            rows = [tuple(x) for x in r] if r.returns_rows else []
            await s.commit()
            return rows
    return client.portal.call(run)


@pytest.fixture
def published(monkeypatch):
    for k, v in OPERATOR.items():
        monkeypatch.setattr(settings, k, v)


def test_health_data_is_encrypted_at_rest(client):
    tg_id, h = someone(client, health=True)
    client.put("/api/intake", headers=h, json={"meds": "метформин", "conditions": ["diabetes"]})
    raw = repr(query(client, "SELECT p.allergies, p.injury, i.data::text FROM users u JOIN profiles p ON p.user_id=u.id JOIN client_intakes i ON i.user_id=u.id WHERE telegram_id=:t", t=tg_id))
    assert raw.count("enc1:") == 3 and not any(w in raw for w in ("nuts", "knees", "diabetes", "метформин", "\\u043c"))
    p = client.get("/api/profile", headers=h).json()
    assert (p["allergies"], p["injury"]) == (["nuts"], "knees")
    assert client.get("/api/intake", headers=h).json()["data"]["meds"] == "метформин"


def test_old_rows_are_encrypted_at_start_and_a_wrong_key_stops_it(client, monkeypatch):
    from cryptography.fernet import Fernet

    from backend.core.sealed import seal_old
    from backend.database.db import engine

    tg_id, h = someone(client, health=True)
    client.put("/api/intake", headers=h, json={"meds": "x"})
    of = "user_id=(SELECT id FROM users WHERE telegram_id=:t)"
    query(client, f"UPDATE profiles SET allergies='{{nuts,fish}}', injury='back' WHERE {of}", t=tg_id)
    query(client, f"UPDATE client_intakes SET data=CAST(:d AS json) WHERE {of}", t=tg_id, d=json.dumps({"meds": "инсулин"}))

    async def start():
        async with engine.begin() as c:
            return await seal_old(c)
    assert client.portal.call(start) >= 3
    assert client.portal.call(start) == 0  # and nothing twice
    raw = repr(query(client, f"SELECT p.allergies, p.injury, i.data::text FROM profiles p JOIN client_intakes i USING (user_id) WHERE {of}", t=tg_id))
    assert raw.count("enc1:") == 3
    p = client.get("/api/profile", headers=h).json()
    assert (p["allergies"], p["injury"], client.get("/api/intake", headers=h).json()["data"]["meds"]) == (["nuts", "fish"], "back", "инсулин")
    for key in ("", Fernet.generate_key().decode()):
        monkeypatch.setattr(settings, "health_key", key)
        with pytest.raises(RuntimeError, match="HEALTH_KEY"):
            client.portal.call(start)


def test_documents_appear_only_with_an_operator(client, monkeypatch):
    assert client.get("/legal/privacy").status_code == 404
    for k, v in OPERATOR.items():
        monkeypatch.setattr(settings, k, v)
    from backend.api.legal import DOCS

    for name in DOCS:
        page = client.get(f"/legal/{name}")
        assert page.status_code == 200 and "ИП &lt;Тест&gt;" in page.text and "data@example.test" in page.text
        assert not any("{" + k + "}" in page.text for k in ("operator", "inn", "address", "email", "hosting"))
    assert client.get("/legal/../.env").status_code == 404 and client.get("/legal/passwd").status_code == 404
    r = client.get("/legal/privacy")
    assert r.headers["x-content-type-options"] == "nosniff" and "frame-ancestors" in r.headers["content-security-policy"]
    assert client.get("/openapi.json").status_code == 404


def test_publishing_asks_everyone_again_and_keeps_the_proof(client, published):
    tg_id = random.randint(3 * 10**9, 4 * 10**9)
    h = {"Authorization": f"tma {make_init_data({**USER, 'id': tg_id})}"}
    client.post("/api/auth", headers=h)
    query(client, "UPDATE users SET consent_at=now() WHERE telegram_id=:t", t=tg_id)  # agreed before there were documents
    got = lambda: client.post("/api/auth", headers=h).json()["settings"]  # noqa: E731
    assert got()["consent"] is False and got()["documents"] and got()["privacy_url"].endswith("/legal/privacy")
    client.post("/api/consent", headers=h, json={"health": True, "ai": True})
    assert got()["consent"] and got()["ai_consent"]
    client.post("/api/consent", headers=h, json={"health": False})  # the AI answer stays when it isn't sent
    assert got()["ai_consent"] and not got()["health_consent"]
    log = query(client, "SELECT kind, granted, version FROM consent_events WHERE user_id=(SELECT id FROM users WHERE telegram_id=:t) ORDER BY id", t=tg_id)
    from backend.api.legal import VERSION
    assert log == [("terms", True, VERSION), ("main", True, VERSION), ("health", True, VERSION), ("ai", True, VERSION), ("health", False, VERSION)]


def test_the_chat_waits_for_the_consent(client, published):
    from backend.bot import consent

    tg_id = random.randint(3 * 10**9, 4 * 10**9)
    log, handled = [], []

    async def handler(event, data):
        handled.append(event)

    async def send_message(chat_id, text, reply_markup=None, **kw):
        log.append((text, reply_markup))

    def say(words):
        m = FakeMsg(tg_id, words, log)
        m.chat = SimpleNamespace(id=tg_id, type="private")
        m.bot = SimpleNamespace(send_message=send_message)
        client.portal.call(consent.gate, handler, m, {})
    say("гречка 150 г")
    assert handled == [] and "соглашение" in log[-1][0]
    say("/delete")
    assert len(handled) == 1

    def tap(data, fn):
        call = FakeCall(tg_id, data, log)

        async def edit_text(text, reply_markup=None, **kw):
            log.append((text, reply_markup))
        call.message.edit_text = edit_text
        client.portal.call(fn, call)
    tap("cg:terms", consent.accept_terms)
    assert buttons_of(log[-1][1])[0].callback_data == "cg:ok"  # the data consent is a step of its own
    say("гречка 150 г")
    assert len(handled) == 1
    tap("cg:ok", consent.agree)
    say("гречка 150 г")
    assert len(handled) == 2


def test_health_never_goes_to_the_ai_or_to_an_uninvited_coach(client, published):
    from fastapi import HTTPException

    from backend.api import ai
    from backend.api.report import gather
    from backend.database.db import SessionLocal
    from backend.database.models import User

    tg_id, h = someone(client, health=True)

    async def run():
        async with SessionLocal() as s:
            user = await s.scalar(select(User).where(User.telegram_id == tg_id))
            prompt = await ai.summary_data(s, user, "week")
            with pytest.MonkeyPatch.context() as m:
                m.setattr(settings, "anthropic_api_key", "k")
                with pytest.raises(HTTPException) as e:
                    await ai.use_quota(s, user, "nex")
            return prompt, e.value.status_code, (await gather(s, user, 7, health=False))["person"], (await gather(s, user, 7))["person"]
    prompt, status, coach, own = client.portal.call(run)
    assert "орехи" not in prompt and "колени" not in prompt and "ограничения по здоровью" in prompt
    assert status == 403  # no AI consent
    assert (coach["allergies"], coach["injury"]) == (None, None) and own["allergies"] == "орехи"


def test_deletion_leaves_no_trace_of_the_chat(client):
    tg_id, h = someone(client)
    query(client, "INSERT INTO outbox (telegram_id, kind, text) VALUES (:t, 'text', 'x')", t=tg_id)
    query(client, "INSERT INTO chat_cleanup (chat_id, message_id, delete_at) VALUES (:t, 1, now())", t=tg_id)
    assert client.delete("/api/account", headers=h).status_code == 204
    for table, column in (("outbox", "telegram_id"), ("chat_cleanup", "chat_id"), ("day_card", "chat_id"), ("users", "telegram_id")):
        assert query(client, f"SELECT 1 FROM {table} WHERE {column}=:t", t=tg_id) == []


def test_errors_and_logs_carry_no_values():
    import inspect

    from backend.bot import chat
    from backend.database.db import engine

    assert engine.sync_engine.hide_parameters is True
    assert "voice heard" not in inspect.getsource(chat)
