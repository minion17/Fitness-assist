"""Server-enforced consent: exercise real API paths, no external AI or Telegram."""
import pytest
from sqlalchemy import func, select

from backend.api import legal
from backend.core.config import settings
from backend.database.db import SessionLocal
from backend.database.models import User, Profile, Visit
from conftest import PROFILE, new_user_headers

OPERATOR = {"operator_name": "Test operator", "operator_address": "Test address",
            "operator_email": "privacy@example.test", "hosting": "Test host"}


def accept(health=False, ai=None):
    return {"health": health, "ai": ai, "terms": True, "main": True, "documents_version": legal.version()}


def publish(monkeypatch):
    for k, v in OPERATOR.items():
        monkeypatch.setattr(settings, k, v)


def test_published_documents_require_current_consent_even_via_direct_api(client, monkeypatch):
    publish(monkeypatch)
    h = new_user_headers()
    assert client.put("/api/profile", headers=h, json=PROFILE).status_code == 403
    auth = client.post("/api/auth", headers=h).json()
    assert not auth["settings"]["consent"] and auth["profile"] is None
    boot = client.post("/api/bootstrap", headers=h).json()
    assert not boot["auth"]["settings"]["consent"]

    async def preconsent_state():
        async with SessionLocal() as s:
            uid = auth["id"]
            visits = await s.scalar(select(func.count()).select_from(Visit).where(Visit.user_id == uid))
            return visits, await s.get(Profile, uid), (await s.get(User, uid)).xp
    assert client.portal.call(preconsent_state) == (0, None, 0)
    for route in ("/api/profile", "/api/food-logs", "/api/water", "/api/settings",
                  "/api/subscription", "/api/programs"):
        assert client.get(route, headers=h).status_code == 403, route
    assert client.post("/api/water", headers=h, json={"delta_ml": 250}).status_code == 403
    assert client.get("/api/programs").status_code == 200  # truly public, anonymous
    assert client.post("/api/consent", headers=h, json=accept(False, False)).status_code == 200
    assert client.put("/api/profile", headers=h, json=PROFILE).status_code == 200
    assert client.post("/api/water", headers=h, json={"delta_ml": 250}).status_code == 200


def test_legacy_consent_does_not_count_and_bootstrap_does_not_expose_diary(client, monkeypatch):
    h = new_user_headers()
    assert client.post("/api/consent", headers=h, json={"health": False}).status_code == 200
    assert client.put("/api/profile", headers=h, json=PROFILE).status_code == 200
    assert client.post("/api/water", headers=h, json={"delta_ml": 250}).status_code == 200
    uid = client.post("/api/auth", headers=h).json()["id"]

    async def ledger():
        async with SessionLocal() as s:
            user = await s.get(User, uid)
            return user.consent_version, user.xp, await s.get(Profile, uid)
    before = client.portal.call(ledger)
    assert before[0] == "app-v1"
    publish(monkeypatch)
    auth = client.post("/api/auth", headers=h).json()
    assert not auth["settings"]["consent"] and auth["profile"] is None
    b = client.post("/api/bootstrap", headers=h).json()
    assert not b["auth"]["settings"]["consent"] and b["auth"]["profile"] is None
    assert b["water"]["ml"] == 0 and b["workout_logs"] == [] and b["measurements"] == []
    assert b["food_day"]["items"] == [] and b["achievements"]["items"] == [] and b["quests"] is None
    assert client.portal.call(ledger)[1] == before[1]
    assert client.get("/api/profile", headers=h).status_code == 403
    assert client.post("/api/export", headers=h, json={}).status_code == 200
    assert client.post("/api/consent", headers=h, json=accept(False, False)).status_code == 200
    after = client.post("/api/bootstrap", headers=h).json()
    assert after["auth"]["profile"]["weight_kg"] == PROFILE["weight_kg"]
    assert after["water"]["ml"] == 250


def test_stale_account_can_export_and_delete_without_accepting_new_terms(client, monkeypatch):
    h = new_user_headers()
    client.put("/api/profile", headers=h, json=PROFILE)
    publish(monkeypatch)
    assert client.post("/api/export", headers=h, json={}).status_code == 200
    assert client.delete("/api/account", headers=h).status_code == 204
    assert client.get("/api/profile", headers=h).status_code == 403


def test_ai_fails_closed_when_docs_missing_and_after_withdrawal(client, monkeypatch):
    from backend.core import ai
    calls = []

    async def tool(*args, **kwargs):
        calls.append("tool")
        return {"items": []}

    async def response(*args, **kwargs):
        calls.append("text")
        return "Test summary"

    monkeypatch.setattr(settings, "anthropic_api_key", "test")
    monkeypatch.setattr(ai, "call_tool", tool)
    monkeypatch.setattr(ai, "call_text", response)
    h = new_user_headers()
    assert client.post("/api/consent", headers=h, json={"health": False, "ai": True}).status_code == 503
    meal = lambda: client.post("/api/ai/meal/text", headers=h, json={"text": "яблоко"})
    assert meal().status_code == 403
    assert not client.get("/api/ai/status", headers=h).json()["enabled"]
    assert calls == []
    publish(monkeypatch)
    assert meal().status_code == 403
    client.post("/api/consent", headers=h, json=accept(False, False))
    assert meal().status_code == 403
    assert calls == []
    client.post("/api/consent", headers=h, json={"health": False, "ai": True})
    assert meal().status_code == 200 and calls == ["tool"]
    assert client.get("/api/ai/summary", headers=h).status_code == 200
    assert client.get("/api/ai/status", headers=h).json()["enabled"]
    client.post("/api/consent", headers=h, json={"health": False, "ai": False})
    assert not client.get("/api/ai/status", headers=h).json()["enabled"]
    assert meal().status_code == 403
    assert client.get("/api/ai/summary", headers=h).status_code == 403  # even cached
    assert calls == ["tool", "text"]


def test_reaccept_main_does_not_silently_carry_ai_consent_to_new_version(client, monkeypatch):
    publish(monkeypatch)
    h = new_user_headers()
    client.post("/api/consent", headers=h, json=accept(False, True))
    uid = client.post("/api/auth", headers=h).json()["id"]

    async def stale():
        async with SessionLocal.begin() as s:
            u = await s.get(User, uid)
            u.consent_version = "old-version"
    client.portal.call(stale)
    assert not client.post("/api/auth", headers=h).json()["settings"]["consent"]
    client.post("/api/consent", headers=h, json=accept(False))
    out = client.post("/api/auth", headers=h).json()["settings"]
    assert out["consent"] and not out["ai_consent"]


def test_legal_guard_can_fail_closed_at_startup(monkeypatch):
    monkeypatch.setattr(settings, "require_legal_documents", True)
    with pytest.raises(RuntimeError, match="legal"):
        legal.check_startup()
    publish(monkeypatch)
    legal.check_startup()


def test_stale_owner_can_withdraw_optional_consent_without_accepting_main(client, monkeypatch):
    publish(monkeypatch)
    h = new_user_headers()
    assert client.post("/api/consent", headers=h, json=accept(True, True)).status_code == 200
    assert client.put("/api/profile", headers=h, json={**PROFILE, "allergies": ["nuts"]}).status_code == 200
    uid = client.post("/api/auth", headers=h).json()["id"]

    async def stale():
        async with SessionLocal.begin() as s:
            user = await s.get(User, uid)
            user.consent_version = "old-version"
    client.portal.call(stale)
    assert client.delete("/api/consent/ai", headers=h).status_code == 204
    assert client.delete("/api/consent/health", headers=h).status_code == 204
    assert client.get("/api/profile", headers=h).status_code == 403
    assert not client.post("/api/auth", headers=h).json()["settings"]["consent"]

    async def inspect():
        async with SessionLocal() as s:
            user = await s.get(User, uid)
            profile = await s.get(Profile, uid)
            return user.ai_consent_at, user.health_consent_at, user.consent_version, profile.allergies
    assert client.portal.call(inspect) == (None, None, "old-version", None)


@pytest.mark.parametrize("extra", [{}, {"terms": True, "main": True, "documents_version": "old-version"},
                                   {"terms": False, "main": True}, {"terms": True, "main": False}])
def test_new_or_stale_main_consent_cannot_be_stamped_by_cached_form(client, monkeypatch, extra):
    publish(monkeypatch)
    h = new_user_headers()
    auth = client.post("/api/auth", headers=h).json()
    uid = auth["id"]
    response = client.post("/api/consent", headers=h, json={"health": False, "ai": True, **extra})
    assert response.status_code == 409
    assert client.get("/api/profile", headers=h).status_code == 403

    async def inspect():
        from backend.database.models import ConsentEvent
        async with SessionLocal() as s:
            u = await s.get(User, uid)
            count = await s.scalar(select(func.count()).select_from(ConsentEvent).where(ConsentEvent.user_id == uid))
            return u.consent_at, u.ai_consent_at, count
    assert client.portal.call(inspect) == (None, None, 0)


def test_published_documents_version_is_reported_and_required_after_update(client, monkeypatch):
    publish(monkeypatch)
    h = new_user_headers()
    auth = client.post("/api/auth", headers=h).json()
    assert auth["settings"]["documents_version"] == legal.version()
    data = {"health": False, "terms": True, "main": True, "documents_version": legal.version()}
    assert client.post("/api/consent", headers=h, json=data).status_code == 200
    monkeypatch.setattr(legal, "VERSION", "2027-01-01")
    assert client.post("/api/bootstrap", headers=h).json()["auth"]["settings"]["documents_version"] == "2027-01-01"
    assert client.post("/api/consent", headers=h, json=data).status_code == 409
    assert client.get("/api/profile", headers=h).status_code == 403
    assert client.post("/api/consent", headers=h, json={**data, "documents_version": legal.version()}).status_code == 200
    assert client.post("/api/consent", headers=h, json={"health": False, "ai": True}).status_code == 200
    assert client.delete("/api/consent/ai", headers=h).status_code == 204
