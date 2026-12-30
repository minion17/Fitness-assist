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
    from backend.api import legal
    proof = {"terms": True, "main": True, "documents_version": legal.version()} if legal.ready() else {}
    client.post("/api/consent", headers=h, json={"health": health, **proof})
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
    client.post("/api/consent", headers=h, json={"health": True, "ai": True, "terms": True, "main": True, "documents_version": "2026-12-27"})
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
        call.message.chat.type = "private"

        async def edit_text(text, reply_markup=None, **kw):
            log.append((text, reply_markup))
        call.message.edit_text = edit_text
        client.portal.call(fn, call)
    tap(consent.terms_step()[2], consent.accept_terms)
    assert buttons_of(log[-1][1])[0].callback_data == consent.data_step()[2]  # the data consent is a step of its own
    say("гречка 150 г")
    assert len(handled) == 1
    tap(consent.data_step()[2], consent.agree)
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


def test_old_bot_consent_button_cannot_grant_current_consent(client, published):
    from backend.bot import consent
    tg_id = random.randint(3 * 10**9, 4 * 10**9)
    log = []
    call = FakeCall(tg_id, "cg:ok", log)
    call.message.chat.type = "private"

    async def edit_text(text, reply_markup=None, **kw):
        log.append((text, reply_markup))
    call.message.edit_text = edit_text
    client.portal.call(consent.agree, call)
    assert client.portal.call(consent.missing, tg_id)
    assert query(client, "SELECT kind FROM consent_events WHERE user_id=(SELECT id FROM users WHERE telegram_id=:t)", t=tg_id) == []


def test_current_bot_data_consent_requires_terms_first(client, published):
    from backend.api import legal
    from backend.bot import consent
    tg_id = random.randint(3 * 10**9, 4 * 10**9)
    log = []
    call = FakeCall(tg_id, "cg:ok:" + legal.version(), log)
    call.message.chat.type = "private"

    async def edit_text(text, reply_markup=None, **kw):
        log.append((text, reply_markup))
    call.message.edit_text = edit_text
    client.portal.call(consent.agree, call)
    assert client.portal.call(consent.missing, tg_id)
    assert query(client, "SELECT kind FROM consent_events WHERE user_id=(SELECT id FROM users WHERE telegram_id=:t)", t=tg_id) == []


@pytest.mark.parametrize("arg", [None, "f123", "g123", "c123"])
def test_bot_start_waits_for_current_consent_before_private_data(client, published, monkeypatch, arg):
    from backend.bot import main, chat
    tg_id, _ = someone(client)
    query(client, "UPDATE users SET consent_version='app-v1' WHERE telegram_id=:t", t=tg_id)
    log = []
    m = FakeMsg(tg_id, "/start", log)
    m.chat.type = "private"

    async def send_message(chat_id, text, reply_markup=None, **kw):
        log.append((text, reply_markup))

    async def private_access(*args, **kwargs):
        raise AssertionError("Access to private data or invitations before present consent")

    m.bot = SimpleNamespace(send_message=send_message)
    monkeypatch.setattr(chat, "me", private_access)
    monkeypatch.setattr(main, "befriend", private_access)
    client.portal.call(main.welcome, m, SimpleNamespace(args=arg) if arg else None)
    assert "соглашение" in log[-1][0]


@pytest.mark.parametrize("mode", ["unlinked_report", "unshared_intake", "stale_report"])
def test_queued_coach_pdf_cannot_outlive_access(client, published, mode):
    from backend.api import coach
    from backend.bot import outbox
    from backend.database.db import SessionLocal
    from backend.database.models import User
    uid, h = someone(client, health=True)
    cid, ch = someone(client)
    inv = client.post("/api/coach/invite", headers=h).json()["code"]
    assert client.put("/api/intake", headers=h, json={"meds": "privacy-test", "share_with_coach": True}).status_code == 200
    sent = []

    async def take():
        async with SessionLocal() as s:
            c = await s.scalar(select(User).where(User.telegram_id == cid))
            u, _ = await coach.accept(s, inv, c)
            return u.id

    client_id = client.portal.call(take)
    kind = "intake" if mode == "unshared_intake" else "report"
    path = f"/api/coach/clients/{client_id}/" + ("intake/pdf" if kind == "intake" else "report")
    assert client.post(path, headers=ch, json={"days": 7}).status_code == 200
    if mode == "unlinked_report":
        link_id = client.get("/api/coach/mine", headers=h).json()[0]["id"]
        assert client.delete(f"/api/coach/links/{link_id}", headers=h).status_code == 200
    elif mode == "unshared_intake":
        assert client.put("/api/intake", headers=h, json={"meds": "privacy-test", "share_with_coach": False}).status_code == 200
    else:
        query(client, "UPDATE users SET consent_version='app-v1' WHERE telegram_id=:t", t=uid)

    async def send_document(*args, **kwargs):
        sent.append(args[0])

    async def deliver():
        async with SessionLocal() as s:
            from backend.database.models import Outbox
            message = await s.scalar(select(Outbox).where(Outbox.telegram_id == cid, Outbox.kind == kind))
            await (outbox.send_report if kind == "report" else outbox.send_intake)(SimpleNamespace(send_document=send_document), s, message)

    client.portal.call(deliver)
    assert sent == []


def test_coach_cannot_retrieve_stale_client_data(client, published):
    from backend.api import coach
    from backend.database.db import SessionLocal
    from backend.database.models import User
    uid, h = someone(client)
    cid, ch = someone(client)
    inv = client.post("/api/coach/invite", headers=h).json()["code"]

    async def take():
        async with SessionLocal() as s:
            c = await s.scalar(select(User).where(User.telegram_id == cid))
            u, _ = await coach.accept(s, inv, c)
            return u.id

    client_id = client.portal.call(take)
    assert client.get(f"/api/coach/clients/{client_id}", headers=ch).status_code == 200
    query(client, "UPDATE users SET consent_version='app-v1' WHERE telegram_id=:t", t=uid)
    assert client.get("/api/coach/clients", headers=ch).json() == []
    assert client.get(f"/api/coach/clients/{client_id}", headers=ch).status_code == 404
    assert client.post(f"/api/coach/clients/{client_id}/report", headers=ch, json={"days": 7}).status_code == 404


def test_stale_profile_and_unconsented_account_do_not_receive_reminders(client, published):
    from datetime import datetime, timedelta, timezone
    from backend.bot.reminders import collect
    from backend.database.db import SessionLocal

    stale_id, stale_h = someone(client)
    fresh_id, fresh_h = someone(client)
    now = datetime.now(timezone.utc).replace(hour=11, minute=5, second=0, microsecond=0)  # 14:05 Moscow
    cfg = {"meals": True, "water": False, "streak": False, "breakfast_at": "09:00", "lunch_at": "14:00", "dinner_at": "20:00", "streak_at": "21:00"}
    for h in (stale_h, fresh_h):
        assert client.put("/api/reminders", headers=h, json=cfg).status_code == 200
    query(client, "UPDATE users SET consent_version='app-v1', device_tz='Europe/Moscow' WHERE telegram_id=:t", t=stale_id)
    query(client, "UPDATE users SET device_tz='Europe/Moscow' WHERE telegram_id=:t", t=fresh_id)
    new_id = random.randint(3 * 10**9, 4 * 10**9)
    nh = {"Authorization": f"tma {make_init_data({**USER, 'id': new_id})}"}
    client.post("/api/auth", headers=nh)
    query(client, "UPDATE users SET created_at=:created, device_tz='Europe/Moscow' WHERE telegram_id=:t", t=new_id, created=now-timedelta(hours=5))

    async def run():
        async with SessionLocal() as s:
            return await collect(s, now)

    recipients = {i for i, *_ in client.portal.call(run)}
    assert fresh_id in recipients
    assert stale_id not in recipients
    assert new_id not in recipients


def test_stale_consent_does_not_block_actual_stars_receipts_or_paysupport(client, published, monkeypatch):
    from datetime import datetime, timezone
    from aiogram.types import Chat, Message
    from aiogram.types import User as TGUser
    from aiogram.types import SuccessfulPayment, RefundedPayment
    from backend.bot import consent
    uid = random.randint(3 * 10**9, 4 * 10**9)
    processed, blocked = [], []

    async def handler(event, data):
        processed.append(event)

    async def ask(bot, chat_id):
        blocked.append(chat_id)

    monkeypatch.setattr(consent, "ask", ask)
    base = dict(message_id=1, date=datetime.now(timezone.utc), chat=Chat(id=uid, type="private"),
                from_user=TGUser(id=uid, first_name="Test", is_bot=False))
    fields = dict(currency="XTR", total_amount=1, invoice_payload="test", telegram_payment_charge_id="test", provider_payment_charge_id="test")
    cases = [Message(**base, successful_payment=SuccessfulPayment(**fields)),
             Message(**base, refunded_payment=RefundedPayment(**fields)),
             Message(**base, text="/paysupport")]
    for msg in cases:
        client.portal.call(consent.gate, handler, msg, {})
    assert processed == cases
    assert not blocked
    for ordinary_text in ("/paysupportfake", "/startfree", "payment successful"):
        msg = Message(**base, text=ordinary_text)
        client.portal.call(consent.gate, handler, msg, {})
    assert processed == cases
    assert blocked == [uid, uid, uid]


@pytest.mark.parametrize("mode", ["left", "stale", "inactive", "wrong_chat"])
def test_queued_family_list_and_poll_recheck_original_access(client, published, mode):
    from backend.api import groups
    from backend.bot import outbox
    from backend.database.db import SessionLocal
    from backend.database.models import User, MenuPoll, Outbox
    from unittest.mock import AsyncMock
    uid, h = someone(client)
    gid_chat = -random.randint(10**12, 2*10**12)

    async def family():
        async with SessionLocal() as s:
            u = await s.scalar(select(User).where(User.telegram_id == uid))
            g = await groups.added(s, gid_chat, "Family", u)
            return g.id, u.id
    gid, owner_id = client.portal.call(family)
    sl = client.post("/api/shopping/share", headers=h, json={"group_id":gid,"items":[{"name":"test"}]}).json()["id"]
    # Build the same durable poll and queued event without entering the nutrition planner.
    async def make_poll():
        async with SessionLocal() as s:
            p = MenuPoll(user_id=owner_id, chat_id=gid_chat, dishes=[{"id":"s","name":"test","votes":{}}])
            s.add(p)
            await s.flush()
            s.add(Outbox(telegram_id=gid_chat, kind="menupoll", text=str(p.id), user_id=owner_id))
            await s.commit()
            return p.id
    poll = client.portal.call(make_poll)
    if mode == "left":
        query(client, "DELETE FROM group_members WHERE group_id=:g AND user_id=:u", g=gid, u=owner_id)
    elif mode == "inactive":
        query(client, "UPDATE group_chats SET active=false WHERE id=:g", g=gid)
    elif mode == "stale":
        query(client, "UPDATE users SET consent_version='app-v1' WHERE telegram_id=:t", t=uid)
    else:
        query(client, "UPDATE outbox SET telegram_id=:t WHERE user_id=:u AND kind IN ('shoplist','menupoll')", t=uid, u=owner_id)
    bot = SimpleNamespace(send_message=AsyncMock(return_value=SimpleNamespace(message_id=123)))

    async def run():
        async with SessionLocal() as s:
            for kind, ident, fn in [("shoplist",sl,outbox.send_shopping),("menupoll",poll,outbox.send_poll)]:
                m = await s.scalar(select(Outbox).where(Outbox.kind==kind, Outbox.text==str(ident)))
                await fn(bot,s,m)
    client.portal.call(run)
    assert bot.send_message.await_count == 0


def test_unstructured_queued_social_group_and_coach_text_never_leaks(client, published, monkeypatch):
    from backend.bot import outbox
    from backend.api import groups
    from backend.database.db import SessionLocal
    from backend.database.models import User, Outbox
    from unittest.mock import AsyncMock
    uid, h = someone(client)
    stale_id, _ = someone(client)
    gid_chat = -random.randint(10**12, 2*10**12)
    marker = "LEAK-PRIVATE-UNVERIFIABLE"
    query(client, "UPDATE users SET consent_version='app-v1' WHERE telegram_id=:t", t=stale_id)
    async def queue():
        async with SessionLocal() as s:
            u = await s.scalar(select(User).where(User.telegram_id==uid))
            await groups.added(s,gid_chat,"Family",u)
            for target, kind in [(uid,"coach"),(uid,"text"),(gid_chat,"group"),(stale_id,"rest")]:
                s.add(Outbox(telegram_id=target, kind=kind, text=marker))
            await s.commit()
    client.portal.call(queue)
    async def only_ours(s):
        return list(await s.scalars(select(Outbox).where(Outbox.text==marker, Outbox.sent_at.is_(None))))
    monkeypatch.setattr(outbox,"pending_messages",only_ours)
    bot=SimpleNamespace(send_message=AsyncMock())
    client.portal.call(outbox.send_pending,bot,lambda:None)
    assert all(marker not in str(c) for c in bot.send_message.await_args_list)
    assert all(c.args[0] not in (stale_id,gid_chat) for c in bot.send_message.await_args_list)
    assert query(client,"SELECT count(*) FROM outbox WHERE text=:m AND sent_at IS NULL",m=marker)==[(0,)]


def test_published_personal_messages_arrive_and_named_people_must_agree(client, published, monkeypatch):
    from unittest.mock import AsyncMock

    from backend.api.social import notify
    from backend.bot import outbox
    from backend.database.db import SessionLocal
    from backend.database.models import Outbox, User
    me, friend, stale = (someone(client)[0] for _ in range(3))
    query(client, "UPDATE users SET consent_version='app-v1' WHERE telegram_id=:t", t=stale)
    mark = f"личное-{me}"

    async def queue():
        async with SessionLocal() as s:
            u = {t: await s.scalar(select(User).where(User.telegram_id == t)) for t in (me, friend, stale)}
            notify(s, u[me], f"{mark} награда", about=[])
            notify(s, u[me], f"{mark} дуэль", about=[u[friend].id, u[me].id])
            notify(s, u[me], f"{mark} отозвал", about=[u[friend].id, u[stale].id])
            notify(s, u[me], f"{mark} удалён", about=[2**31 - 1])
            notify(s, u[stale], f"{mark} без согласия", about=[])
            s.add(Outbox(telegram_id=me, text=f"{mark} рассылка", about=[], card={"kind": "update", "text": "Новое"}))
            await s.commit()
    client.portal.call(queue)

    async def only_ours(s):
        return list(await s.scalars(select(Outbox).where(Outbox.text.startswith(mark), Outbox.sent_at.is_(None)).order_by(Outbox.id)))
    monkeypatch.setattr(outbox, "pending_messages", only_ours)
    bot = SimpleNamespace(send_message=AsyncMock(), send_photo=AsyncMock())
    client.portal.call(outbox.send_pending, bot, lambda: None)
    assert [c.args[1] for c in bot.send_message.await_args_list] == [f"{mark} награда", f"{mark} дуэль"]
    assert [c.kwargs["caption"] for c in bot.send_photo.await_args_list] == [f"{mark} рассылка"]


def test_stale_group_member_not_in_rank_and_cannot_join(client, published):
    from datetime import date
    from backend.api import groups
    from backend.database.db import SessionLocal
    from backend.database.models import User, GroupMember
    uid,h=someone(client)
    stale,_=someone(client)
    gid_chat=-random.randint(10**12,2*10**12)

    async def run():
        async with SessionLocal() as s:
            current=await s.scalar(select(User).where(User.telegram_id==uid))
            other=await s.scalar(select(User).where(User.telegram_id==stale))
            g=await groups.added(s,gid_chat,"Family",current)
            await groups.join(s,g,other)
            await s.commit()
            from backend.api import legal
            other.consent_version=legal.LEGACY_VERSION
            await s.commit()
            rows=await groups.week(s,g,date.today())
            await s.delete(await s.get(GroupMember,(g.id,other.id)))
            await s.commit()
            joined=await groups.join(s,g,other)
            return [u.telegram_id for u,_,_ in rows], joined
    assert client.portal.call(run)==([uid],False)


def test_published_family_callbacks_require_current_actor_and_author(client, published):
    from backend.api import groups
    from backend.bot import chat, outbox
    from backend.database.db import SessionLocal
    from backend.database.models import User, ShoppingList, Outbox
    from unittest.mock import AsyncMock
    uid, h = someone(client)
    aid, _ = someone(client)
    group_id = -random.randint(10**12, 2*10**12)
    async def family():
        async with SessionLocal() as s:
            u = await s.scalar(select(User).where(User.telegram_id == uid))
            return (await groups.added(s, group_id, "Family", u)).id
    gid = client.portal.call(family)
    sl = client.post("/api/shopping/share", headers=h, json={"group_id":gid,"items":[{"name":"test"}]}).json()["id"]
    bot = SimpleNamespace(send_message=AsyncMock(return_value=SimpleNamespace(message_id=123)))
    async def deliver():
        async with SessionLocal() as s:
            m=await s.scalar(select(Outbox).where(Outbox.kind=="shoplist",Outbox.text==str(sl)))
            await outbox.send_shopping(bot,s,m)
            return (await s.get(ShoppingList,sl)).message_id
    assert client.portal.call(deliver)==123
    def tap(actor):
        call=SimpleNamespace(data=f"sl:{sl}:0",from_user=SimpleNamespace(id=actor,first_name="Actor"),
                             message=SimpleNamespace(chat=SimpleNamespace(id=group_id),edit_text=AsyncMock()),answer=AsyncMock())
        client.portal.call(chat.shopping_tick,call)
        return call
    assert tap(aid).message.edit_text.await_count==1
    query(client,"UPDATE users SET consent_version='app-v1' WHERE telegram_id=:t",t=aid)
    assert tap(aid).message.edit_text.await_count==0
    query(client,"UPDATE users SET consent_version='app-v1' WHERE telegram_id=:t",t=uid)
    assert tap(uid).message.edit_text.await_count==0


def test_published_weekly_coach_message_is_only_pointer_when_authorized(client,published,monkeypatch):
    from backend.api import coach
    from backend.bot import outbox
    from backend.database.db import SessionLocal
    from backend.database.models import User, Outbox
    from unittest.mock import AsyncMock
    uid,h=someone(client)
    cid,ch=someone(client)
    inv=client.post("/api/coach/invite",headers=h).json()["code"]
    marker="UNSTRUCTURED-SENSITIVE-SUMMARY"
    async def queue():
        async with SessionLocal() as s:
            c=await s.scalar(select(User).where(User.telegram_id==cid))
            await coach.accept(s,inv,c)
            s.add(Outbox(telegram_id=cid,kind="coach",text=marker))
            await s.commit()
    client.portal.call(queue)
    async def only_ours(s):
        return list(await s.scalars(select(Outbox).where(Outbox.text==marker,Outbox.sent_at.is_(None))))
    monkeypatch.setattr(outbox,"pending_messages",only_ours)
    bot=SimpleNamespace(send_message=AsyncMock())
    client.portal.call(outbox.send_pending,bot,lambda:None)
    assert bot.send_message.await_count==1
    assert marker not in bot.send_message.await_args.args[1]
    assert "сводка" in bot.send_message.await_args.args[1]
    query(client,"UPDATE users SET consent_version='app-v1' WHERE telegram_id=:t",t=uid)
    query(client,"UPDATE outbox SET sent_at=NULL WHERE telegram_id=:t AND text=:m",t=cid,m=marker)
    bot.send_message.reset_mock()
    client.portal.call(outbox.send_pending,bot,lambda:None)
    assert bot.send_message.await_count==0
