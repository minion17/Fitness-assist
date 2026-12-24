"""Bulk diary operations: one receipt/effect under lost responses, cancellation and rollback."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from uuid import uuid4
import pytest
from conftest import new_user_headers
from test_food_history_integrity import create_product, add_log, diary


def prepare(client, op, h):
    p = create_product(client, h)
    today = date.fromisoformat(diary(client, h)["date"])
    past = (today - timedelta(days=2)).isoformat()
    if op == "batch":
        return "/api/food-logs/batch", {"meal_type": "lunch", "day": today.isoformat(),
                                        "items": [{"product_id": p["id"], "amount_g": 100}]}, "logged"
    if op == "ai":
        return "/api/ai/meal/confirm", {"meal_type": "lunch", "day": today.isoformat(), "items": [{
            "product_id": None, "name": "Тест AI", "grams": 100, "kcal_100g": 130, "protein_100g": 10,
            "fat_100g": 6, "carbs_100g": 9}]}, "added"
    add_log(client, h, p, 100, day=past)
    if op == "copy":
        return "/api/food-logs/copy", {"meal_type": "breakfast", "from_day": past, "to_day": today.isoformat()}, "copied"
    saved = client.post("/api/meal-sets", headers=h, json={"name": "Набор", "from_day": past, "meal_type": "breakfast"})
    assert saved.status_code == 200, saved.text
    return f"/api/meal-sets/{saved.json()['id']}/log", {"meal_type": "lunch", "day": today.isoformat()}, "logged"


@pytest.mark.parametrize("op", ["batch", "ai", "copy", "set"])
def test_concurrent_retries_and_deliberate_repeat(client, op):
    h = new_user_headers()
    path, body, count = prepare(client, op, h)
    body["client_request_id"] = str(uuid4())
    def send(_): return client.post(path, headers=h, json=body)
    with ThreadPoolExecutor(max_workers=4) as pool:
        calls = list(pool.map(send, range(4)))
    assert all(r.status_code == 200 for r in calls), [r.text for r in calls]
    results = [r.json() for r in calls]
    assert all(r[count] == 1 for r in results)
    assert len(diary(client, h)["items"]) == 1
    assert len({tuple(r["ids"]) for r in results}) == 1
    assert sum(r["xp_awarded"] for r in results) == 10
    assert client.post(path, headers=h, json={**body, "meal_type": "dinner"}).status_code == 409
    assert len(diary(client, h)["items"]) == 1
    final = client.post(path, headers=h, json={**body, "client_request_id": str(uuid4())})
    assert final.status_code == 200 and final.json()["xp_awarded"] == 0
    assert len(diary(client, h)["items"]) == 2


@pytest.mark.parametrize("op", ["batch", "ai", "copy", "set"])
def test_rollback_after_xp_settlement_exception(client, monkeypatch, op):
    from backend.database import rewards
    h = new_user_headers()
    path, body, count = prepare(client, op, h)
    body["client_request_id"] = str(uuid4())
    original = rewards.award_xp
    async def fail(*args, **kwargs):
        await original(*args, **kwargs)
        raise RuntimeError("Injected failure in XP transaction")
    with monkeypatch.context() as m:
        m.setattr(rewards, "award_xp", fail)
        with pytest.raises(RuntimeError, match="Injected failure"):
            client.post(path, headers=h, json=body)
    assert diary(client, h)["items"] == []
    response = client.post(path, headers=h, json=body)
    assert response.status_code == 200, response.text
    assert response.json()[count] == 1 and response.json()["xp_awarded"] == 10
    assert len(diary(client, h)["items"]) == 1


def test_isolation_validation_conflict_and_no_resurrection(client):
    h, other = new_user_headers(), new_user_headers()
    path, body, _ = prepare(client, "batch", h)
    body["client_request_id"] = str(uuid4())
    bad = {**body, "items": [*body["items"], {"product_id": -1, "amount_g": 100}]}
    assert client.post(path, headers=h, json=bad).status_code == 404
    assert diary(client, h)["items"] == []
    original = client.post(path, headers=h, json=body).json()
    assert original["logged"] == 1
    assert client.post(path, headers=other, json=body).status_code == 404
    _, foreign, _ = prepare(client, "batch", other)
    foreign["client_request_id"] = body["client_request_id"]
    assert client.post(path, headers=other, json=foreign).status_code == 200
    assert len(diary(client, other)["items"]) == 1
    ai_path, ai_body, _ = prepare(client, "ai", h)
    ai_body["client_request_id"] = body["client_request_id"]
    assert client.post(ai_path, headers=h, json=ai_body).status_code == 409
    assert client.delete(f"/api/food-logs/{original['ids'][0]}", headers=h).status_code == 200
    again = client.post(path, headers=h, json=body)
    assert again.status_code == 200 and again.json()["ids"] == original["ids"]
    assert again.json()["xp_awarded"] == 0 and diary(client, h)["items"] == []


@pytest.mark.parametrize("op", ["batch", "ai", "copy", "set"])
def test_bulk_cancellation_is_owned_atomic_and_permanent(client, op):
    h, other = new_user_headers(), new_user_headers()
    path, body, _ = prepare(client, op, h)
    body["client_request_id"] = str(uuid4())
    undo = f"/api/food-logs/bulk-by-request/{body['client_request_id']}"
    logged = client.post(path, headers=h, json=body)
    assert logged.status_code == 200 and len(diary(client, h)["items"]) == 1
    assert client.delete(undo, headers=other).status_code == 200
    assert len(diary(client, h)["items"]) == 1
    assert client.delete(undo, headers=h).status_code == 200
    assert client.delete(undo, headers=h).status_code == 200
    assert client.post(path, headers=h, json=body).status_code == 410
    assert diary(client, h)["items"] == []
    uid = client.post("/api/auth", headers=h).json()["id"]
    from backend.database.db import SessionLocal
    from backend.database.models import User, XpEvent
    from sqlalchemy import func, select
    async def ledger():
        async with SessionLocal() as s:
            user = await s.get(User, uid)
            count = await s.scalar(select(func.count(XpEvent.id)).where(XpEvent.user_id == uid, XpEvent.event_type == "meal_logged"))
            return user.xp, count
    assert client.portal.call(ledger) == (0, 0)


def test_concurrent_bulk_cancel_before_or_after_post(client):
    h = new_user_headers()
    path, body, _ = prepare(client, "batch", h)
    body["client_request_id"] = str(uuid4())
    undo = f"/api/food-logs/bulk-by-request/{body['client_request_id']}"
    with ThreadPoolExecutor(max_workers=2) as pool:
        a = pool.submit(client.post, path, headers=h, json=body)
        b = pool.submit(client.delete, undo, headers=h)
        assert a.result().status_code in (200, 410)
        assert b.result().status_code == 200
    assert client.post(path, headers=h, json=body).status_code == 410
    assert diary(client, h)["items"] == []
    body["client_request_id"] = str(uuid4())
    undo = f"/api/food-logs/bulk-by-request/{body['client_request_id']}"
    assert client.delete(undo, headers=h).status_code == 200
    assert client.post(path, headers=h, json=body).status_code == 410


def test_replay_does_not_read_removed_set_or_modified_source(client):
    h = new_user_headers()
    path, body, _ = prepare(client, "set", h)
    body["client_request_id"] = str(uuid4())
    first = client.post(path, headers=h, json=body).json()
    assert client.delete(path.removesuffix('/log'), headers=h).status_code == 200
    second = client.post(path, headers=h, json=body)
    assert second.status_code == 200 and second.json()["ids"] == first["ids"]
    assert len(diary(client, h)["items"]) == 1
    other = new_user_headers()
    path, body, _ = prepare(client, "copy", other)
    body["client_request_id"] = str(uuid4())
    first = client.post(path, headers=other, json=body).json()
    rows = client.get('/api/food-logs', headers=other, params={"day":body["from_day"]}).json()["items"]
    assert client.delete(f"/api/food-logs/{rows[0]['id']}", headers=other).status_code == 200
    second = client.post(path, headers=other, json=body)
    assert second.status_code == 200 and second.json()["ids"] == first["ids"]
    assert len(diary(client, other)["items"]) == 1


def test_cancel_removes_whole_batch_but_keeps_other_meal_rows_and_xp(client):
    h = new_user_headers();p = create_product(client,h);other = add_log(client,h,p,100)
    body = {"meal_type": "breakfast", "items": [{"product_id":p["id"], "amount_g":100}]*3,
            "client_request_id":str(uuid4())}
    first = client.post('/api/food-logs/batch', headers=h, json=body).json()
    assert first['logged'] == 3 and first['xp_awarded'] == 0
    assert len(diary(client,h)['items']) == 4
    assert client.delete(f"/api/food-logs/bulk-by-request/{body['client_request_id']}",headers=h).status_code == 200
    assert [row['id'] for row in diary(client,h)['items']] == [other['id']]
    assert diary(client,h)['totals']['kcal'] == 110
    uid=client.post('/api/auth',headers=h).json()['id']
    from backend.database.db import SessionLocal
    from backend.database.models import User
    async def xp():
        async with SessionLocal() as s: return (await s.get(User,uid)).xp
    assert client.portal.call(xp)==10
    assert client.delete(f"/api/food-logs/{other['id']}",headers=h).status_code==200
    assert client.portal.call(xp)==0
