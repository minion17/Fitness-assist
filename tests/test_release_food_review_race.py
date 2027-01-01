"""Real PostgreSQL interleaving: food mutation and diary confirmation serialize per owner."""
import asyncio
from unittest.mock import patch

import httpx
import pytest

from conftest import new_user_headers
from backend.api.main import app
from backend.api import energy
from backend.core import clock
from backend.database import economy as economy_v2, rewards


@pytest.mark.parametrize("managed", [False, True])
def test_review_delete_serializes_per_owner(client, monkeypatch, managed):
    monkeypatch.setattr(economy_v2.settings, "economy_v2", managed)
    headers = [dict(new_user_headers(), **{"X-Timezone": "UTC"}) for _ in range(2)]
    day = clock.today().isoformat()
    food = []
    for h in headers:
        if managed:
            assert client.post("/api/economy/activate", headers=h).status_code == 200
        p = client.post("/api/products", headers=h, json={"name": "Synthetic race food", "kcal": 200, "protein_g": 15, "fat_g": 5, "carbs_g": 25})
        assert p.status_code == 200
        r = client.post("/api/food-logs", headers=h, json={"product_id": p.json()["id"], "amount_g": 200, "meal_type": "lunch", "day": day})
        assert r.status_code == 200
        food.append(r.json()["id"])
        assert client.put("/api/food-day/review", headers=h, json={"day": day, "complete": True}).json()["complete"]

    async def race():
        locked = asyncio.Event()
        release = asyncio.Event()
        mutation_attempt = asyncio.Event()
        original_reviews = energy.reviews
        original_revoke = rewards.revoke_xp
        original_owner = economy_v2.lock_owner
        first = True

        async def pause_first(*args, **kwargs):
            nonlocal first
            if first:
                first = False
                locked.set()
                await release.wait()
            return await original_reviews(*args, **kwargs)

        async def observe_owner(*args, **kwargs):
            mutation_attempt.set()
            return await original_owner(*args, **kwargs)

        async def observe_revoke(*args, **kwargs):
            mutation_attempt.set()
            return await original_revoke(*args, **kwargs)

        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app, raise_app_exceptions=False), base_url="http://testserver") as api:
            with patch.object(energy, "reviews", pause_first), patch.object(economy_v2, "lock_owner", observe_owner), patch.object(rewards, "revoke_xp", observe_revoke):
                repeat = asyncio.create_task(api.put("/api/food-day/review", headers=headers[0], json={"day": day, "complete": True}))
                try:
                    await asyncio.wait_for(locked.wait(), timeout=10)
                    other = await asyncio.wait_for(api.put("/api/food-day/review", headers=headers[1], json={"day": day, "complete": True}), timeout=10)
                    assert other.status_code == 200 and other.json()["complete"]
                    mutation_attempt.clear()
                    delete = asyncio.create_task(api.delete(f"/api/food-logs/{food[0]}", headers=headers[0]))
                    await asyncio.wait_for(mutation_attempt.wait(), timeout=10)
                finally:
                    release.set()
                responses = await asyncio.wait_for(asyncio.gather(repeat, delete), timeout=20)
                return [r.status_code for r in responses]

    assert client.portal.call(race) == [200, 200]
    states = [client.get(f"/api/food-day/review?day={day}", headers=h).json() for h in headers]
    assert not states[0]["complete"] and states[0]["num_entries"] == 0
    assert states[1]["complete"] and states[1]["num_entries"] == 1


@pytest.mark.parametrize("managed", [False, True])
def test_delete_invalidates_stale_apply_and_recalc(client, monkeypatch, managed):
    """Exactly 18 confirmations qualify; a pending edit removes one before both readers acquire the owner."""
    from datetime import timedelta
    from conftest import PROFILE
    from backend.api import main as api_main
    from backend.database.db import SessionLocal
    from backend.database.models import FoodLog, Profile, User

    monkeypatch.setattr(economy_v2.settings, "economy_v2", managed)
    h = dict(new_user_headers(), **{"X-Timezone": "UTC"})
    assert client.put("/api/profile", headers=h, json=PROFILE).status_code == 200
    if managed:
        assert client.post("/api/economy/activate", headers=h).status_code == 200
    p = client.post("/api/products", headers=h, json={"name": "Synthetic evidence plate", "kcal": 200, "protein_g": 15, "fat_g": 5, "carbs_g": 25})
    assert p.status_code == 200
    today = clock.today()
    logs = []
    for back in [*range(1, 13), *range(15, 21)]:
        day = (today - timedelta(days=back)).isoformat()
        r = client.post("/api/food-logs", headers=h, json={"product_id": p.json()["id"], "amount_g": 1000, "meal_type": "lunch", "day": day})
        assert r.status_code == 200
        logs.append(r.json()["id"])
        assert client.put("/api/food-day/review", headers=h, json={"day": day, "complete": True}).json()["complete"]
    for back in (20, 14, 7, 1):
        assert client.put("/api/measurements", headers=h, json={"measured_on": (today - timedelta(days=back)).isoformat(), "weight_kg": PROFILE["weight_kg"]}).status_code == 200
    assert client.post("/api/insights/energy/auto", headers=h, json={"on": True}).status_code == 200
    before = client.get("/api/insights/energy", headers=h).json()
    assert before["quality"] == "usable_for_review" and before["days_logged"] == 18 and before["suggest"]

    async def race():
        edited = asyncio.Event()
        both_attempted = asyncio.Event()
        release = asyncio.Event()
        original_settle = api_main.settle_meal_xp
        original_setting = energy.setting
        attempts = 0

        async def pause_after_delete(*args, **kwargs):
            edited.set()
            await release.wait()
            return await original_settle(*args, **kwargs)

        async def observe_setting(*args, **kwargs):
            nonlocal attempts
            attempts += 1
            if attempts == 2:
                both_attempted.set()
            return await original_setting(*args, **kwargs)

        async with SessionLocal() as s:
            uid = (await s.get(FoodLog, logs[0])).user_id
        async def recalculate():
            async with SessionLocal() as s:
                user = await s.get(User, uid)
                profile = await s.get(Profile, uid)
                return await energy.recalc(s, user, profile)

        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app, raise_app_exceptions=False), base_url="http://testserver") as api:
            with patch.object(api_main, "settle_meal_xp", pause_after_delete), patch.object(energy, "setting", observe_setting):
                mutation = asyncio.create_task(api.delete(f"/api/food-logs/{logs[0]}", headers=h))
                try:
                    await asyncio.wait_for(edited.wait(), timeout=10)
                    apply = asyncio.create_task(api.post("/api/insights/energy/apply", headers=h, json={"kcal": before["suggest"]}))
                    recalc = asyncio.create_task(recalculate())
                    await asyncio.wait_for(both_attempted.wait(), timeout=10)
                finally:
                    release.set()
                deleted, applied, proposal = await asyncio.wait_for(asyncio.gather(mutation, apply, recalc), timeout=20)
                return deleted.status_code, applied.status_code, proposal

    assert client.portal.call(race) == (200, 422, None)
    after = client.get("/api/insights/energy", headers=h).json()
    assert after["days_logged"] == 17 and after["quality"] != "usable_for_review"
    assert after["kcal_override"] is None and "suggest" not in after
