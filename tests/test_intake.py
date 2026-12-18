import random

from conftest import USER, make_init_data
from sqlalchemy import select

from backend.api import coach as coach_api
from backend.api.intake import Intake
from backend.bot.intake import render
from backend.database.db import SessionLocal
from backend.database.models import ClientIntake, CoachLink, Outbox, User
from test_backend import PROFILE

FORM = {"sports": [{"sport": "Футбол", "period": "2012–2018", "note": "КМС"}, {"sport": " ", "period": "", "note": ""}], "break_since": "m6", "per_week": 2,
        "conditions": ["pressure"], "injuries": "Связка, 2019", "doctor_ok": "unknown", "analyses": [{"name": "Глюкоза", "value": "5,4 ммоль/л", "date": "01.12.2026"}],
        "share_with_coach": False}


def test_intake_needs_health_consent_is_erased_with_it_and_a_coach_sees_it_only_if_shared(client, seeded):
    ids = [random.randint(7 * 10**10, 8 * 10**10) for _ in range(2)]
    hs = [{"Authorization": f"tma {make_init_data({**USER, 'id': i, 'first_name': n})}"} for i, n in zip(ids, ("Аня", "Тренер"))]
    for h in hs:
        client.put("/api/profile", headers=h, json=PROFILE)
    me = hs[0]

    assert client.put("/api/intake", headers=me, json=FORM).status_code == 403  # no health consent yet
    assert client.get("/api/intake", headers=me).json() == {"health_consent": False, "data": None, "updated_at": None}
    client.post("/api/consent", headers=me, json={"health": True})
    assert client.put("/api/intake", headers=me, json={"break_since": "never ever"}).status_code == 422  # only the listed answers
    assert client.put("/api/intake", headers=me, json=FORM).json() == {"ok": True}
    got = client.get("/api/intake", headers=me).json()
    assert got["health_consent"] and [s["sport"] for s in got["data"]["sports"]] == ["Футбол"]  # the blank row is dropped

    async def link():
        async with SessionLocal() as s:
            a = await s.scalar(select(User.id).where(User.telegram_id == ids[0]))
            c = await s.scalar(select(User.id).where(User.telegram_id == ids[1]))
            s.add(CoachLink(coach_id=c, client_id=a, code=f"t{ids[0]}"))
            await s.commit()
            return a
    uid = client.portal.call(link)
    assert client.get(f"/api/coach/clients/{uid}", headers=hs[1]).json()["intake"] is False
    assert client.post(f"/api/coach/clients/{uid}/intake/pdf", headers=hs[1]).status_code == 404  # not shared
    client.put("/api/intake", headers=me, json={**FORM, "share_with_coach": True})
    assert client.get(f"/api/coach/clients/{uid}", headers=hs[1]).json()["intake"] is True
    assert client.post(f"/api/coach/clients/{uid}/intake/pdf", headers=hs[1]).json() == {"ok": True}
    assert client.post(f"/api/coach/clients/{uid}/intake/pdf", headers=hs[1]).status_code == 429  # one at a time
    assert client.post("/api/intake/pdf", headers=me).json() == {"ok": True}

    async def queued():
        async with SessionLocal() as s:
            return sorted((await s.scalars(select(Outbox.telegram_id).where(Outbox.kind == "intake", Outbox.user_id == uid))).all())
    assert client.portal.call(queued) == sorted(ids)  # one for the coach, one for the client

    client.post("/api/consent", headers=me, json={"health": False})  # withdrawing erases it

    async def left():
        async with SessionLocal() as s:
            return await s.get(ClientIntake, uid)
    assert client.portal.call(left) is None
    assert client.get(f"/api/coach/clients/{uid}", headers=hs[1]).json()["intake"] is False


def test_intake_pdf_renders_filled_and_empty():
    assert coach_api  # the module imports cleanly with the new model
    form = Intake(**{**FORM, "sports": [{"sport": "Футбол", "period": "", "note": ""}], "goals": "Похудеть к лету"}).model_dump()
    assert render({"name": "Аня", "person": [("Рост", "170 см")], "form": form})[:5] == b"%PDF-"
    assert render({"name": "Аня", "person": [], "form": Intake().model_dump()})[:5] == b"%PDF-"
