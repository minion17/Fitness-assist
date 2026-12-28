"""One real delta per Mini App request UUID; bot and old clients still accept bare deltas."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import uuid4

import pytest

from conftest import new_user_headers


def date_for(client, h):
    return client.post("/api/bootstrap", headers=h).json()["food_day"]["date"]


def test_water_retry_concurrent_and_user_scoped(client):
    h, other = new_user_headers(), new_user_headers()
    day = date_for(client, h)
    body = {"delta_ml": 250, "day": day, "client_request_id": str(uuid4())}
    with ThreadPoolExecutor(max_workers=4) as pool:
        responses = list(pool.map(lambda _: client.post("/api/water", headers=h, json=body), range(4)))
    assert all(r.status_code == 200 and r.json()["ml"] == 250 for r in responses)
    assert client.get("/api/water", headers=h).json()["ml"] == 250
    assert client.post("/api/water", headers=h, json={**body, "delta_ml": 500}).status_code == 409
    assert client.post("/api/water", headers=other, json=body).json()["ml"] == 250
    assert client.post("/api/water", headers=h, json={**body, "client_request_id": str(uuid4())}).json()["ml"] == 500
    assert client.post("/api/water", headers=h, json={"delta_ml": 250}).json()["ml"] == 750
    assert client.post("/api/water", headers=h, json=body).json()["ml"] == 750  # a replay returns the current total, not a stale receipt


def test_water_replay_across_midnight_uses_frozen_day_and_no_duplicate_xp(client, monkeypatch):
    from backend.core import clock
    from datetime import date
    h = new_user_headers()
    today = date.fromisoformat(date_for(client, h))
    assert client.post("/api/water", headers=h, json={"delta_ml": 1000}).json()["ml"] == 1000
    body = {"delta_ml": 1000, "day": today.isoformat(), "client_request_id": str(uuid4())}
    r = client.post("/api/water", headers=h, json=body).json()
    assert r["ml"] == 2000 and r["xp_awarded"] == 10
    monkeypatch.setattr(clock, "today", lambda: today + timedelta(days=1))
    again = client.post("/api/water", headers=h, json=body).json()
    assert again["ml"] == 2000 and again["xp_awarded"] == 0
    assert client.get("/api/water", headers=h).json()["ml"] == 0


def test_water_atomic_failure_rolls_back_delta_and_receipt(client, monkeypatch):
    from backend.api import daily
    h = new_user_headers()
    body = {"delta_ml": 250, "day": date_for(client, h), "client_request_id": str(uuid4())}
    async def fail(*args, **kwargs):
        raise RuntimeError("Injected water settlement failure")
    with monkeypatch.context() as m:
        m.setattr(daily, "sync_evolution", fail)
        with pytest.raises(RuntimeError, match="Injected water settlement failure"):
            client.post("/api/water", headers=h, json=body)
    assert client.get("/api/water", headers=h).json()["ml"] == 0
    assert client.post("/api/water", headers=h, json=body).json()["ml"] == 250
