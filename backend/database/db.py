import logging

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from backend.core.config import settings

engine = create_async_engine(settings.database_url, pool_pre_ping=True)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_session():
    async with SessionLocal() as session:
        yield session


trgm = False  # pg_trgm is there: search lets the index pick candidates and find typos (backend.api.main.search_products)


async def supports_cyrillic_trigrams(connection) -> bool:
    # Extension presence alone is insufficient: a C-locale cluster can return no Cyrillic words.
    value = await connection.scalar(text("SELECT word_similarity('творг', 'творог')"))
    return value is not None and value > 0


async def init_db() -> None:
    # shortcut: create_all instead of migrations; switch to Alembic once the schema starts changing
    from backend.database import models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        # create_all doesn't add columns to existing tables; idempotent column additions go here.
        for ddl in ADDED_COLUMNS:
            await conn.execute(text(ddl))
    # Speeds product search 5-15x on a big catalog. pg_trgm ships with PostgreSQL; if it isn't there, search still works.
    try:
        async with engine.begin() as conn:
            await conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
            await conn.execute(text("CREATE INDEX IF NOT EXISTS ix_products_search_trgm ON products USING gin (search_text gin_trgm_ops)"))
        async with engine.connect() as conn:
            available = await supports_cyrillic_trigrams(conn)
        global trgm
        trgm = available
    except Exception as e:  # noqa: BLE001
        logging.getLogger(__name__).warning("Search index skipped (pg_trgm unavailable): %s", e)


ADDED_COLUMNS = [
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS retail_key VARCHAR(64)",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_products_retail_key ON products (retail_key)",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS retail_searchable BOOLEAN NOT NULL DEFAULT true",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS retail_sources JSON",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS manufacturer VARCHAR(250)",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS nutrition_basis VARCHAR(20)",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS sugar_g DOUBLE PRECISION",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS salt_g DOUBLE PRECISION",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS fiber_g DOUBLE PRECISION",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS eaten_count INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS selected_title VARCHAR(32)",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS showcase VARCHAR[] NOT NULL DEFAULT ARRAY[]::VARCHAR[]",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS pinned_badge VARCHAR(32)",
    "ALTER TABLE exercises ADD COLUMN IF NOT EXISTS owner_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE",
    "ALTER TABLE exercises DROP CONSTRAINT IF EXISTS exercises_name_key",
    "ALTER TABLE program_exercises ADD COLUMN IF NOT EXISTS unit VARCHAR(10) NOT NULL DEFAULT 'reps'",
    "ALTER TABLE program_exercises ADD COLUMN IF NOT EXISTS superset INTEGER",
    "ALTER TABLE program_exercises ADD COLUMN IF NOT EXISTS planned_weights DOUBLE PRECISION[]",
    "ALTER TABLE workout_sets ADD COLUMN IF NOT EXISTS effort VARCHAR(5)",
    "ALTER TABLE teams ADD COLUMN IF NOT EXISTS results_for DATE",
    "ALTER TABLE workout_sets ALTER COLUMN reps DROP NOT NULL",
    "ALTER TABLE workout_sets ADD COLUMN IF NOT EXISTS duration_seconds INTEGER",
    "ALTER TABLE programs ADD COLUMN IF NOT EXISTS owner_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE",
    "ALTER TABLE programs DROP CONSTRAINT IF EXISTS programs_name_key",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS owner_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE",
    "CREATE INDEX IF NOT EXISTS ix_products_owner_user_id ON products (owner_user_id)",
    "CREATE INDEX IF NOT EXISTS ix_food_logs_product_id ON food_logs (product_id)",  # search ranks by how often it's eaten
    "ALTER TABLE food_logs ADD COLUMN IF NOT EXISTS snack_slot VARCHAR(5)",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS theme VARCHAR(8)",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS streak_freezes INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE reminder_settings ADD COLUMN IF NOT EXISTS weekly BOOLEAN NOT NULL DEFAULT true",
    "ALTER TABLE reminder_settings ADD COLUMN IF NOT EXISTS tidy BOOLEAN NOT NULL DEFAULT true",
    "ALTER TABLE reminder_settings ADD COLUMN IF NOT EXISTS checkin BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE reminder_settings ADD COLUMN IF NOT EXISTS checkin_at VARCHAR(5) NOT NULL DEFAULT '09:00'",
    "ALTER TABLE workout_logs ADD COLUMN IF NOT EXISTS effort VARCHAR(5)",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS kcal_auto BOOLEAN NOT NULL DEFAULT true",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS kcal_auto_at DATE",
    "ALTER TABLE month_entries ADD COLUMN IF NOT EXISTS theme VARCHAR(20)",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS unverified BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS added_by INTEGER REFERENCES users(id) ON DELETE SET NULL",
    "ALTER TABLE reminder_settings ADD COLUMN IF NOT EXISTS weekly_at VARCHAR(5) NOT NULL DEFAULT '19:00'",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS accent VARCHAR(7)",
    "ALTER TABLE users DROP COLUMN IF EXISTS timezone",  # was a manual choice; now always the phone's zone
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS device_tz VARCHAR(64)",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_code VARCHAR(16) UNIQUE",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS invited_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS boost_until TIMESTAMPTZ",
    "ALTER TABLE duels ADD COLUMN IF NOT EXISTS rewarded BOOLEAN NOT NULL DEFAULT false",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS health_consent_at TIMESTAMPTZ",
    "ALTER TABLE habits ADD COLUMN IF NOT EXISTS remind_at VARCHAR(5)",
    *(f"ALTER TABLE products ADD COLUMN IF NOT EXISTS {c}" for c in ("piece_g FLOAT", "piece_name VARCHAR(20)", "ml_g FLOAT", "tbsp_g FLOAT")),
    "ALTER TABLE food_logs ADD COLUMN IF NOT EXISTS unit VARCHAR(12)",
    "ALTER TABLE food_logs ADD COLUMN IF NOT EXISTS qty FLOAT",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS target_weight_kg FLOAT",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS kcal_override INTEGER",
    "ALTER TABLE exercises ADD COLUMN IF NOT EXISTS source_id VARCHAR(80)",
    "CREATE INDEX IF NOT EXISTS ix_exercises_source_id ON exercises (source_id)",
    "ALTER TABLE exercises ADD COLUMN IF NOT EXISTS primary_muscles VARCHAR[]",
    "ALTER TABLE exercises ADD COLUMN IF NOT EXISTS secondary_muscles VARCHAR[]",
    "ALTER TABLE exercises ADD COLUMN IF NOT EXISTS images VARCHAR[]",
    "ALTER TABLE exercises ADD COLUMN IF NOT EXISTS category VARCHAR(24)",
    "ALTER TABLE exercises ADD COLUMN IF NOT EXISTS mechanic VARCHAR(16)",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS body_now INTEGER",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS body_target INTEGER",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS squats VARCHAR(8)",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS pushups VARCHAR(8)",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS pullups VARCHAR(8)",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS place VARCHAR(8)",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS focus VARCHAR[]",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS training_days INTEGER[]",
    "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS target_date DATE",
    "ALTER TABLE reminder_settings ADD COLUMN IF NOT EXISTS workout BOOLEAN NOT NULL DEFAULT true",
    "ALTER TABLE reminder_settings ADD COLUMN IF NOT EXISTS workout_at VARCHAR(5) NOT NULL DEFAULT '09:00'",
    "ALTER TABLE outbox ADD COLUMN IF NOT EXISTS send_after TIMESTAMPTZ",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS league_tier INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS program_id INTEGER REFERENCES programs(id) ON DELETE SET NULL",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS portion_g FLOAT",
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS portion_name VARCHAR(40)",
    *(f"ALTER TABLE meal_preferences ADD COLUMN IF NOT EXISTS {c}" for c in (
        "persons INTEGER NOT NULL DEFAULT 1",
        "selected_meals VARCHAR[] NOT NULL DEFAULT ARRAY['breakfast','lunch','dinner']::VARCHAR[]",
        "shared_meals VARCHAR[] NOT NULL DEFAULT ARRAY[]::VARCHAR[]",
        "dietary_type VARCHAR(16) NOT NULL DEFAULT 'omnivore'",
        "cooking_mode VARCHAR(16) NOT NULL DEFAULT 'daily'",
        "batch_days INTEGER NOT NULL DEFAULT 2",
        "liked_recipe_ids VARCHAR[] NOT NULL DEFAULT ARRAY[]::VARCHAR[]",
        "disliked_recipe_ids VARCHAR[] NOT NULL DEFAULT ARRAY[]::VARCHAR[]",
        "sex VARCHAR(8)",
        "quick BOOLEAN NOT NULL DEFAULT false",
        "children INTEGER NOT NULL DEFAULT 0",
        "shop VARCHAR(16) NOT NULL DEFAULT 'magnit'",
        "protein_snacks BOOLEAN NOT NULL DEFAULT false",
    )),
    # name+brand unique only among shared products (was: across all, which blocked users' own dishes)
    "ALTER TABLE products DROP CONSTRAINT IF EXISTS products_name_brand_key",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_products_shared_name_brand ON products (name, brand) WHERE owner_user_id IS NULL",
    *(f"ALTER TABLE profiles ADD COLUMN IF NOT EXISTS {c}" for c in (
        "experience VARCHAR(16)", "equipment VARCHAR[]", "sessions_per_week INTEGER", "session_minutes INTEGER",
        "allergies VARCHAR[]", "meals_per_day INTEGER", "sleep_hours FLOAT", "stress VARCHAR(16)", "injury VARCHAR(16)",
    )),
    # 3 old goals -> 5 Logos goals
    "UPDATE profiles SET goal = CASE goal WHEN 'lose' THEN 'weight_loss' WHEN 'maintain' THEN 'maintenance' "
    "WHEN 'gain' THEN 'muscle_gain' ELSE goal END WHERE goal IN ('lose', 'maintain', 'gain')",
    # products saved from Open Food Facts before HTML entities were decoded
    *(f"""UPDATE products SET {c} = replace(replace(replace({c}, '&quot;', '"'), '&#39;', ''''), '&amp;', '&')
          WHERE {c} LIKE '%&%;%'""" for c in ("name", "brand", "search_text")),
    "ALTER TABLE workout_logs ADD COLUMN IF NOT EXISTS after BOOLEAN NOT NULL DEFAULT false",
]


__all__ = ["engine", "SessionLocal", "Base", "AsyncSession", "get_session", "init_db"]
