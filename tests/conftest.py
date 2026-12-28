"""Shared test setup: env, signed initData, one app client for the whole run (DB pool is bound to its loop)."""
import hashlib
import hmac
import json
import os
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://fitness:fitness@localhost:5432/fitness_test")
os.environ["BOT_TOKEN"] = "123456:TEST-TOKEN"
os.environ["OFF_SYNC"] = "false"  # no network in tests
os.environ["BACKUPS"] = "false"
os.environ["HEALTH_KEY"] = "dGVzdC1rZXktdGVzdC1rZXktdGVzdC1rZXktMTIzNDU="  # the whole suite runs with health data encrypted
os.environ["WEBAPP_URL"] = "https://example.test"

import pytest
from fastapi.testclient import TestClient

TOKEN = os.environ["BOT_TOKEN"]


def make_init_data(user: dict, token: str = TOKEN, auth_date: int | None = None) -> str:
    fields = {"auth_date": str(auth_date or int(time.time())), "query_id": "AAH", "user": json.dumps(user)}
    check = "\n".join(f"{k}={v}" for k, v in sorted(fields.items()))
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


USER = {"id": 777000111, "first_name": "Егор", "username": "egor", "language_code": "ru"}


@pytest.fixture(autouse=True)
def own_timezone():
    """A user's timezone set by one test must not move «today» in the next: after 21:00 UTC the two days differ."""
    from backend.core import clock

    clock.use_tz(None)


@pytest.fixture(scope="session")
def client():
    from backend.api.main import app

    with TestClient(app) as c:
        yield c


PROFILE = {"sex": "male", "birth_year": 1998, "height_cm": 182, "weight_kg": 78.4, "activity": "moderate", "goal": "weight_loss"}


def new_user_headers():
    import random

    return {"Authorization": f"tma {make_init_data({**USER, 'id': random.randint(3 * 10**9, 4 * 10**9)})}"}


@pytest.fixture(scope="session")
def seeded(client):
    from backend.database.db import SessionLocal
    from backend.database.models import Product
    from backend.seed.import_data import run

    async def seed():
        first = await run()
        second = await run()
        async with SessionLocal() as s:
            for name, kcal in [("Тестовый творог 5%", 121), ("Тестовый творог обезжиренный", 71)]:
                from sqlalchemy import select

                if not await s.scalar(select(Product.id).where(Product.name == name)):
                    s.add(Product(name=name, brand="Тест", kcal=kcal, protein_g=17, fat_g=5, carbs_g=3))
            await s.commit()
        return first, second

    return client.portal.call(seed)


def long_workout(client, log_id: int) -> None:
    """Move a workout's start 15 minutes back: XP needs MIN_WORKOUT_MINUTES between start and finish."""
    from datetime import datetime, timedelta, timezone

    from sqlalchemy import update

    from backend.database.db import SessionLocal
    from backend.database.models import WorkoutLog

    async def run():
        async with SessionLocal() as s:
            await s.execute(update(WorkoutLog).where(WorkoutLog.id == log_id).values(started_at=datetime.now(timezone.utc) - timedelta(minutes=15)))
            await s.commit()
    client.portal.call(run)


def set_pro_until(client, headers, until):
    """Test-only fixture: emulate an entitlement granted/revoked by the billing service."""
    from sqlalchemy import update
    from backend.database.db import SessionLocal
    from backend.database.models import User

    uid = client.post('/api/auth', headers=headers).json()['id']

    async def apply():
        async with SessionLocal() as s:
            await s.execute(update(User).where(User.id == uid).values(pro_until=until))
            await s.commit()
    client.portal.call(apply)


def grant_pro(client, headers):
    set_pro_until(client, headers, datetime.now(timezone.utc) + timedelta(days=30))


def versioned_meal_fixture(index=2):
    """Reference snapshot produced by the real frontend, not synthetic nutrient arithmetic."""
    from pathlib import Path
    return json.loads((Path(__file__).parent / "fixtures/meal_catalog_snapshots_v1.json").read_text())[index]


def seed_legacy_meal_plan(client, headers, body, start=None):
    """Simulate historical pre-catalog data without reopening unchecked API writes."""
    from sqlalchemy.dialects.postgresql import insert

    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import SavedMealPlan

    uid = client.post('/api/auth', headers=headers).json()["id"]

    async def apply():
        payload = {**body, "_tracking": {"start": (start or clock.today()).isoformat(), "logs": {}}}
        async with SessionLocal() as s:
            stmt = insert(SavedMealPlan).values(user_id=uid, payload=payload)
            await s.execute(stmt.on_conflict_do_update(index_elements=[SavedMealPlan.user_id], set_={"payload": stmt.excluded.payload}))
            await s.commit()
    client.portal.call(apply)
