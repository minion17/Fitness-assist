import asyncio
import hashlib
import json
import logging
import re
import time
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Annotated, Literal
from types import SimpleNamespace
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import and_, delete, func, literal, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import selectinload

from backend.core import dev_auth, sealed
from backend.core.config import settings
from backend.core.search import alternatives, first_words, fuzzy_allowed, fuzzy_match, has_word, norm, query_words, starts_with_word, typo_pool, word_start
from backend.core.gamification import MIN_WORKOUT_MINUTES, MIN_WORKOUT_SETS, level_progress
from backend.core.nutrition import daily_targets
from backend.core.weight_goal import set_weight_goal
from backend.core.plan import MARK
from backend.core.training_feedback import ADAPTIVE_PROGRAM, decide as training_feedback
from backend.core.training_block_review import build_block_review
from backend.core.training_block_schedule import next_block_schedule
from backend.core.training_schedule import cycle_progress, schedule_slots, upcoming_dates, stored_cycle, assignment_view, defer_assignment, change_assignment_schedule
from backend.core.training_completion import plan_completion, completion_rows
from backend.core.training_duration import duration_history
from backend.core.training_phases import phase_for, phase_plan, apply_phase, model_items, snapshot_items, phases_of, comparable_prescription
from backend.core.training_quality import calendar_quality
from backend.core.training_feedback import comparison_gap, progression_allowed, progression_hold, recent_workload
from backend.core.streetlift_records import STREETLIFT_IDS, streetlift_record, streetlift_metric, valid_mass
from backend.core.training_profile_conditions import training_profile_conditions, conditions_changed
from backend.core.training_cross_history import comparable_cross_history, local_observation_allows_cross
from backend.core.training_intent import ASSISTED, PULLUPS, WALL, INCLINE, PUSHUPS, DIPS, BENCHMARK_KEYS, IntentError, build_preview, adaptive_minutes
from backend.core.programs import recommend, training_level, EQUIPMENT as QUESTIONNAIRE_EQUIPMENT
from backend.api.ai import router as ai_router
from backend.api.daily import router as daily_router
from backend.api.sleep_diary import router as sleep_diary_router
from backend.api.health_diary import router as health_diary_router
from backend.api.monthly import router as monthly_router
from backend.api.wrap import router as wrap_router
from backend.api.fasting import router as fasting_router
from backend.api.shopping import router as shopping_router
from backend.api.coach import router as coach_router
from backend.api.account import router as account_router
from backend.api.meal_preferences import router as meal_preferences_router
from backend.api.saved_meal_plan import router as saved_meal_plan_router
from backend.api.subscription import router as subscription_router, require_pro
from backend.api.habits import habit_list, router as habits_router
from backend.api.kitchen import router as kitchen_router
from backend.api.energy import router as energy_router
from backend.api.leagues import router as leagues_router
from backend.api.challenges import router as challenges_router
from backend.api.report import router as report_router
from backend.api.library import router as library_router
from backend.api.workout_import import router as workout_import_router
from backend.api.teams import router as teams_router
from backend.api.faq import router as faq_router
from backend.api import legal
from backend.api.intake import router as intake_router
from backend.api.feedback import router as feedback_router
from backend.api.quick_food import product_out, validate_counted, router as quick_food_router
from backend.database.food_history import amount_nutrients, day_totals, snapshot_of, snapshot_product
from backend.api.quests import router as quests_router
from backend.api.shop import available, router as shop_router
from backend.api.social import router as social_router
from backend.api.speech import router as speech_router
from backend.api.stats import for_day, router as stats_router, trained_today
from backend.api.deps import authenticated_telegram_user, get_or_create_user, optional_telegram_user, telegram_user
from backend.core import body_facts, clock
from backend.database.db import AsyncSession, get_session, init_db
from backend.database.models import (
    BodyMeasurement,
    Exercise,
    FoodLog, FoodRequestCancellation,
    Product,
    Outbox,
    Profile,
    Program,
    SearchMiss,
    ProgramDay,
    ProgramExercise,
    User,
    WorkoutLog,
    WorkoutSet,
    WorkoutSetCancellation,
)
from backend.core import alerts, backup, barcode_misses, off_sync, popularity
from backend.database import db as database
from backend.database import economy as economy_v2, academy as academy_preview
from backend.database.rewards import award_xp, revoke_xp, settle_meal_xp, sync_evolution


@asynccontextmanager
async def lifespan(_: FastAPI):
    from backend.core import stars_transport
    stars_transport.check_startup()
    dev_auth.check_startup()
    sealed.check_startup()
    legal.check_startup()
    await init_db()
    tasks = [asyncio.create_task(t()) for on, t in ((settings.off_sync, off_sync.forever),  # Russian products from Open Food Facts
                                                    (settings.off_sync, barcode_misses.forever),  # unknown barcodes, weekly
                                                    (settings.backups, backup.forever),  # daily database copy
                                                    (True, popularity.forever)) if on]  # products.eaten_count, hourly
    yield
    for t in tasks:
        t.cancel()


log = logging.getLogger("api")
app = FastAPI(title="Nextly API", lifespan=lifespan, **({} if settings.dev_auth else {"docs_url": None, "redoc_url": None, "openapi_url": None}))


@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc: Exception):
    """Anything not handled: the user gets a plain 500, the owner gets a message from the bot."""
    # Route templates (not ids/queries) + source locations (not exception body).
    route = getattr(request.scope.get("route"), "path", None) or "unknown"
    detail = alerts.describe(exc)
    log.error("Unhandled error on %s %s: %s", request.method, route, detail)
    await alerts.report(f"API {request.method} {route}", detail)
    return JSONResponse({"detail": "Ошибка на сервере. Мы уже знаем и разбираемся."}, status_code=500)


class ClientError(BaseModel):
    message: str = Field(max_length=500)
    where: str = Field(default="", max_length=120)
    stack: str = Field(default="", max_length=1500)
    build: str = Field(default="", max_length=80)


@app.post("/api/client-error")
async def client_error(body: ClientError, tg: dict = Depends(telegram_user)):
    """A crash in the Mini App on someone's phone (only from real Telegram users, so it can't be spammed anonymously)."""
    # Accept legacy bodies but never forward raw JS exceptions, stacks or URLs.
    kinds = {"TypeError", "ReferenceError", "SyntaxError", "RangeError", "URIError", "EvalError", "Error", "ResourceError", "UnknownError"}
    candidate = body.message.split(":", 1)[0].strip()
    kind = candidate if candidate in kinds else "UnknownError"
    contexts = {"render": "экран", "promise": "promise", "resource": "ресурс", "window": "окно", "экран": "экран", "питание": "питание"}
    where = contexts.get(body.where, "неизвестно")
    build = body.build if re.fullmatch(r"assets/index-[A-Za-z0-9_-]{8}\.js", body.build, flags=re.ASCII) else ""
    await alerts.report(f"приложение {where}", f"{kind}\nСборка: {build}" if build else kind)
    return {"ok": True}
@app.middleware("http")
async def timing(request, call_next):
    """Where the app waits: requests slower than SLOW_MS go to the journal (journalctl -u nextly-api | grep slow)."""
    started = time.perf_counter()
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        vary = [value.strip() for value in response.headers.get("Vary", "").split(",") if value.strip()]
        if "*" not in vary and not any(value.lower() == "authorization" for value in vary):
            vary.append("Authorization")
            response.headers["Vary"]=", ".join(vary)
        if request.headers.get("Authorization") or response.status_code in (401,403):
            response.headers["Cache-Control"]="private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Strict-Transport-Security"] = "max-age=31536000"
    response.headers["Content-Security-Policy"] = "frame-ancestors 'self' https://*.telegram.org"  # Telegram's web version shows the app in a frame
    ms = (time.perf_counter() - started) * 1000
    if ms > SLOW_MS and request.url.path.startswith("/api/"):
        route = getattr(request.scope.get("route"), "path", None) or "unknown"
        log.info("slow %s %s %.0f ms", request.method, route, ms)
    return response


SLOW_MS = 500
app.add_middleware(GZipMiddleware, minimum_size=1000)  # JS/CSS/JSON shrink ~3x: matters through the tunnel
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins.split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health(session: AsyncSession = Depends(get_session)):
    try:
        await session.execute(text("SELECT 1"))
        db = "ok"
    except Exception:  # readiness probes must fail by HTTP status without exposing connection details
        return JSONResponse({"status": "degraded", "database": "unavailable"}, status_code=503)
    return {"status": "ok", "database": db}


def profile_out(profile: Profile | None, trained: bool = False) -> dict | None:
    """targets: today's norm (more carbs on a training day, a bit less on a rest day); targets_base: the plain one."""
    if profile is None:
        return None
    data = ProfileIn.model_validate(profile, from_attributes=True).model_dump()
    base = daily_targets(**{k: data[k] for k in BASE_FIELDS}, calories=profile.kcal_override)
    return {**data, "target_weight_kg": profile.target_weight_kg, "weight_goal_start_kg": profile.weight_goal_start_kg,
            "weight_goal_started_on": profile.weight_goal_started_on, "kcal_override": profile.kcal_override,
            "targets": for_day(profile, base, trained), "targets_base": base,
            "t_tip": body_facts.weight_tip(profile.sex, profile.weight_kg, profile.height_cm)}


async def recommended_program(session: AsyncSession, profile: Profile | None) -> dict | None:
    if profile is None:
        return None
    programs = await session.scalars(
        select(Program).where(Program.owner_user_id.is_(None)).options(selectinload(Program.days).selectinload(ProgramDay.items).selectinload(ProgramExercise.exercise))
    )
    return recommend(programs.all(), profile)


@app.post("/api/auth")
async def auth(tg: dict = Depends(authenticated_telegram_user), session: AsyncSession = Depends(get_session)):
    """Register or refresh the user from verified initData."""
    user = await get_or_create_user(tg, session)
    if legal.ready() and not legal.agreed(user):
        # Obtain only identity + consent prompt, not profile, diary, XP or plan data.
        settings_view = settings_out(user)
        settings_view.update(program_id=None, boost_until=None)
        return {"id": user.id, "telegram_id": user.telegram_id, "first_name": user.first_name,
                "username": user.username, "progress": level_progress(0), "profile": None,
                "recommended_program": None, "settings": settings_view}
    return {
        "id": user.id,
        "telegram_id": user.telegram_id,
        "first_name": user.first_name,
        "username": user.username,
        "progress": {**level_progress(user.xp), "level":max(user.level,level_progress(user.xp)["level"]), **({} if await economy_v2.managed(session,user.id) else {"available":available(user)}), "style": user.name_style},
        "economy_preview": economy_v2.enabled(),
        "academy_preview": academy_preview.enabled(),
        "profile": profile_out(profile := await session.get(Profile, user.id), await trained_today(session, user.id)),
        "recommended_program": await recommended_program(session, profile),
        "settings": settings_out(user),
    }


def settings_out(user: User) -> dict:
    return {"theme": user.theme, "accent": user.accent, "program_id": user.program_id,
            "boost_until": user.boost_until.isoformat() if user.boost_until and user.boost_until > clock.now() else None,
            "device_tz": user.device_tz,
            "consent": legal.agreed(user), "health_consent": user.health_consent_at is not None, "ai_consent": legal.ai_agreed(user),
            "documents": legal.ready(), "documents_version": legal.version() if legal.ready() else None, "privacy_url": legal.privacy_url()}


class SettingsIn(BaseModel):
    """Partial update: only the fields sent are changed."""
    theme: Literal["auto", "dark", "light", "green"] | None = None
    accent: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    program_id: int | None = None


@app.get("/api/settings")
async def get_settings(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    return settings_out(await get_or_create_user(tg, session))


@app.put("/api/settings")
async def save_settings(body: SettingsIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    changes = body.model_dump(exclude_unset=True)
    if "program_id" in changes:
        # Owner row lock also serializes selection with reversible archiving.
        user = await session.scalar(select(User).where(User.id == user.id).with_for_update().execution_options(populate_existing=True))
    if changes.get("program_id") is not None:
        selected = await session.get(Program, changes["program_id"])
        if selected is None or selected.owner_user_id not in (None, user.id) or selected.archived_at is not None:
            raise HTTPException(404, "Программа не найдена")
    for k, v in changes.items():
        setattr(user, k, v)
    await session.commit()
    return settings_out(user)


Equipment = Literal["kettlebell", "band", "bodyweight", "dumbbells", "barbell", "bench", "pullup_bar", "cable_machine", "machine", "treadmill", "exercise_bike"]
Allergy = Literal["dairy", "eggs", "gluten", "nuts", "fish"]
BASE_FIELDS = ("sex", "birth_year", "height_cm", "weight_kg", "activity", "goal")


TrainingPriority = Literal["none", "bench", "squat", "deadlift", "powerlifting", "first_pullup", "pullups", "pushups", "dips", "streetlifting"]
TrainingMovement = Literal["bench", "squat", "deadlift", "pullups", "pushups", "dips"]


class TrainingBenchmarkIn(BaseModel):
    reps: int = Field(ge=0, le=100)
    weight_kg: float | None = Field(default=None, gt=0, le=500, allow_inf_nan=False)
    mode: Literal["bodyweight", "weighted", "band", "wall", "incline"] | None = None


class AthleteLoadIn(BaseModel):
    # Optional facts for a typical active training week, not a medical risk score.
    hard_sessions: dict[Literal["running","combat","physical_work","other"], Annotated[int,Field(ge=0,le=7,strict=True)]] = Field(default_factory=dict,max_length=4)
    recent_strength_days: int | None = Field(default=None,ge=0,le=7,strict=True)
    recent_working_sets: int | None = Field(default=None,ge=0,le=200,strict=True)

    @model_validator(mode="after")
    def matching_volume(self):
        if ((self.recent_strength_days==0 and self.recent_working_sets not in (None,0)) or
            (self.recent_working_sets==0 and self.recent_strength_days not in (None,0))):
            raise ValueError("Проверь число силовых занятий и рабочих подходов")
        return self


class TrainingIntakeIn(BaseModel):
    priority: TrainingPriority = "none"
    benchmarks: dict[TrainingMovement, TrainingBenchmarkIn] = Field(default_factory=dict, max_length=3)
    target_reps: int | None = Field(default=None, ge=1, le=30)
    target_weight_kg: float | None = Field(default=None, gt=0, le=500, allow_inf_nan=False)
    athlete_load: AthleteLoadIn | None = None

    @model_validator(mode="after")
    def matching_results(self):
        expected = {"none": {"bench","squat","deadlift","pullups","pushups","dips"}, "powerlifting":{"squat","bench","deadlift"},
                    "streetlifting":{"pullups","dips"}, "first_pullup":{"pullups"}}
        if set(self.benchmarks) - expected.get(self.priority, {self.priority}):
            raise ValueError("Результат не относится к выбранной цели")
        if self.target_reps is not None or self.target_weight_kg is not None:
            weighted = self.priority in {"bench","squat","deadlift"}
            added = self.priority in {"pullups","dips"} and getattr(self.benchmarks.get(self.priority),"mode",None)=="weighted"
            if self.priority not in {"bench","squat","deadlift","pullups","dips","pushups"} or not self.target_reps or (weighted and self.target_weight_kg is None) or (self.target_weight_kg is not None and not (weighted or added)):
                raise ValueError("Укажи измеримую цель полностью; дополнительный вес только при подтверждённом варианте")
        for movement, value in self.benchmarks.items():
            if movement in {"bench","squat","deadlift"}:
                if not value.reps or value.weight_kg is None or value.mode is not None:
                    raise ValueError("Укажи вес и повторы рабочего подхода")
            elif (value.mode == "weighted") != (value.weight_kg is not None) or (
                    value.mode == "band" and movement != "pullups") or (value.mode in {"wall","incline"} and movement!="pushups"):
                raise ValueError("Проверь вид помощи или дополнительный вес")
        return self


class ProfileIn(BaseModel):
    sex: Literal["male", "female"]
    birth_year: int = Field(ge=date.today().year - 100, le=date.today().year - 14)  # younger only through a parent: we can't check that
    height_cm: int = Field(ge=120, le=230)
    weight_kg: float = Field(ge=30, le=300)
    activity: Literal["low", "light", "moderate", "high", "very_high"]
    goal: Literal["weight_loss", "fat_loss", "maintenance", "muscle_gain", "mass_gain"]
    training_intake: TrainingIntakeIn | None = None
    # extended questionnaire; optional so older clients/profiles keep working
    experience: Literal["beginner", "intermediate", "advanced"] | None = None
    equipment: list[Equipment] | None = Field(default=None, max_length=9)
    sessions_per_week: int | None = Field(default=None, ge=1, le=7)
    session_minutes: Literal[20, 30, 45, 60, 90] | None = None
    allergies: list[Allergy] | None = Field(default=None, max_length=5)
    meals_per_day: Literal[3, 4, 5] | None = None
    sleep_hours: float | None = Field(default=None, ge=3, le=12)
    stress: Literal["low", "moderate", "high"] | None = None
    injury: Literal["knees", "back", "shoulders", "other"] | None = None
    # body and fitness check (newer questionnaire)
    body_now: int | None = Field(default=None, ge=1, le=8)
    body_target: int | None = Field(default=None, ge=1, le=5)
    squats: Literal["lt15", "15_30", "gt30", "unknown"] | None = None
    pushups: Literal["lt10", "10_20", "gt20", "unknown"] | None = None
    pullups: Literal["none", "1_5", "6_10", "gt10", "unknown"] | None = None
    place: Literal["home", "gym", "gym_s", "outdoor"] | None = None
    focus: list[Literal["arms", "chest", "belly", "glutes", "legs", "back"]] | None = Field(default=None, max_length=6)
    target_weight_kg: float | None = Field(default=None, ge=30, le=300)
    training_days: list[Annotated[int, Field(ge=0, le=6)]] | None = Field(default=None, max_length=7)
    target_date: date | None = None

    @field_validator("training_days")
    @classmethod
    def unique_days(cls, v: list[int] | None) -> list[int] | None:
        return sorted(set(v)) if v else None


@app.get("/api/profile")
async def get_profile(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    return profile_out(await session.get(Profile, user.id), await trained_today(session, user.id))


@app.put("/api/profile")
async def save_profile(
    body: ProfileIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)
):
    user = await get_or_create_user(tg, session)
    user = await economy_v2.lock_owner(session,user.id)
    existing = await session.get(Profile, user.id)
    profile = existing or Profile(user_id=user.id)
    data = body.model_dump()
    if "training_intake" not in body.model_fields_set:
        data.pop("training_intake")  # older client: keep the saved training choices
    if data["target_weight_kg"] is None:
        data.pop("target_weight_kg")  # an older client: keep the target set elsewhere (Прогресс)
    if data["target_date"] is not None and data["target_date"] <= clock.today():
        raise HTTPException(422, "Дата цели должна быть в будущем")
    if user.health_consent_at is None:  # health data only with its separate consent (152-ФЗ ст. 10)
        data.update(allergies=None, injury=None)
    if existing and existing.goal != body.goal:
        profile.kcal_override = None  # an accepted norm was for the old goal
        profile.kcal_auto_at = None  # and the data-based one is recalculated for the new goal at the next chance
    if "target_weight_kg" in data:
        set_weight_goal(profile, data.pop("target_weight_kg"), body.weight_kg)
    for k, v in data.items():
        setattr(profile, k, v)
    session.add(profile)
    if existing is None:  # send general guidance once; no training activation
        session.add(Outbox(telegram_id=user.telegram_id, kind="plan", text="", user_id=user.id))
    await session.commit()
    return profile_out(profile, await trained_today(session, user.id))


# ---- Reference data: products, exercises, programs ----


DISHES = ("Готовые блюда", "Супы", "Салаты", "Фастфуд")


@app.get("/api/products/search")
async def search_products(
    q: str = Query(min_length=2, max_length=100),
    quiet: bool = False,  # a first try the app may repeat (e.g. "яйцо 2" before "яйцо"): don't count it as a miss
    tg: dict | None = Depends(optional_telegram_user),
    session: AsyncSession = Depends(get_session),
):
    """Shared catalog plus the caller's own custom products, ranked: the query's own word first ("Мёд" before
    "Печенье утреннее Мёд и фундук", "Картофель" before "Пирожное картошка"), within that what this user ate before,
    the plain product before brands, what people eat most, shorter names. Typos as the last resort."""
    owner = Product.owner_user_id.is_(None)
    user = await get_or_create_user(tg, session) if tg else None
    if user:
        owner = owner | (Product.owner_user_id == user.id)
    words = query_words(q)
    if len(words) == 1 and words[0] in ("коллаген", "collagen", "креатин", "creatine"):
        # A plain supplement query hides incidental public foods (e.g. yogurt
        # with collagen), but never hides the caller's own named product.
        supplement = Product.category == "Спортивное питание"
        if user:
            supplement = supplement | (Product.owner_user_id == user.id)
        owner = owner & supplement
    groups = alternatives(q)
    if not groups:
        return []
    # the plain substring lets the trigram index pick the candidates (147 → 31 ms on 120k products); the regex keeps
    # «a word starts with it» exact
    match = [and_(or_(*(Product.search_text.contains(a, autoescape=True) for a in alts)),
                  or_(*(word_start(Product.search_text, a) for a in alts))) for alts in groups]
    firsts = first_words(q)
    mine = set(await session.scalars(select(FoodLog.product_id).where(FoodLog.user_id == user.id).distinct())) if user else set()
    rows = list(await session.scalars(
        select(Product).where(owner, *match)
        .order_by(or_(*(starts_with_word(Product.search_text, w) for w in firsts)).desc(),
                  or_(*(has_word(Product.search_text, w) for w in firsts)).desc(),
                  or_(*(Product.search_text.startswith(a, autoescape=True) for a in groups[0])).desc(),  # «мол»: Молоко first
                  Product.id.in_(mine or [0]).desc(),  # inside a tier: a cookie once eaten must not beat «Мёд» for «мёд»
                  Product.brand.is_not(None),  # the plain product before its brands ("Молоко 2.5%" before 12 brands of it)
                  Product.category.in_(DISHES),  # «кура»: chicken before «Курица в сливочном соусе»
                  Product.eaten_count.desc(), func.length(Product.name), Product.name)
        .limit(40)
    ))
    if not rows and fuzzy_allowed(q):  # last resort only; never append unrelated results to a successful match
        seen = {p.id for p in rows}
        indexed=database.trgm and (database.trgm_cyrillic or not re.search(r"[а-яё]",words[0],re.I))
        if indexed:  # the index finds words that look alike; Python then checks every word and the first letter
            await session.execute(text("SET LOCAL pg_trgm.word_similarity_threshold = 0.3"))
            similar_ = literal(words[0]).op("<%")(Product.search_text)
            pool = await session.execute(select(Product.id, Product.search_text).where(
                owner, similar_, Product.id.not_in(seen or [0]))
                .order_by(func.word_similarity(words[0], Product.search_text).desc()).limit(300))
            scored = sorted((-fuzzy_match(words, text), len(text), pid) for pid, text in pool)
        else:
            scored=[]
        if not any(score for score,_,_ in scored):
            # C collation's pg_trgm may return 0 even for identical Cyrillic words.
            # Fall back to bounded word candidates, checked by Python Unicode logic.
            pool = await session.execute(select(Product.id, Product.search_text).where(
                owner, typo_pool(Product.search_text, words[0]), Product.id.not_in(seen or [0]))
                .order_by(func.length(Product.search_text),Product.id).limit(3000))
            scored = sorted((-fuzzy_match(words, text), len(text), pid) for pid, text in pool)
        ids = [pid for score, _, pid in scored if score][: 20 - len(rows)]
        if ids:
            found = {p.id: p for p in await session.scalars(select(Product).where(Product.id.in_(ids)))}
            rows += [found[i] for i in ids]
    if not rows and user and not quiet:
        await session.execute(insert(SearchMiss).values(q=" ".join(norm(q).split())[:100], day=clock.today())
                              .on_conflict_do_update(index_elements=["q", "day"], set_={"count": SearchMiss.count + 1}))
        await session.commit()
    return [product_out(p) for p in rows]


@app.get("/api/exercises")
async def list_exercises(brief: bool = False, tg: dict | None = Depends(optional_telegram_user), session: AsyncSession = Depends(get_session)):
    """The library and the user's own exercises. `brief`: without descriptions (1,3 MB → ~0,2 MB) — for pickers."""
    user = await get_or_create_user(tg, session) if tg else None
    access = Exercise.owner_user_id.is_(None)
    if user:
        access = access | (Exercise.owner_user_id == user.id)
    rows = await session.scalars(select(Exercise).where(access).order_by(Exercise.name))
    return [
        {
            "id": e.id, "name": e.name, "muscle_groups": e.muscle_groups, "equipment": e.equipment,
            "difficulty": e.difficulty, "description": None if brief else e.description, "is_bodyweight": e.is_bodyweight, "source_id": e.source_id,
            "primary": e.primary_muscles or [], "secondary": e.secondary_muscles or [], "images": e.images or [],
            "category": e.category, "mechanic": e.mechanic, "mine": e.owner_user_id is not None,
        }
        for e in rows
        if e.owner_user_id is not None or e.name != "Удержание гири дном вверх у плеча"
    ]


class CustomExerciseIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)


@app.post("/api/exercises")
async def create_custom_exercise(body: CustomExerciseIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "Введи название упражнения")
    exercise = await session.scalar(select(Exercise).where(Exercise.name == name, Exercise.owner_user_id == user.id))
    if exercise is None:
        exercise = Exercise(name=name, owner_user_id=user.id, muscle_groups=[], equipment=[], difficulty="beginner", is_bodyweight=False)
        session.add(exercise)
        await session.commit()
        await session.refresh(exercise)
    return {"id": exercise.id, "name": exercise.name}


def program_day_out(day, phase=None, round_number=None, timing_logs=(), timing_now=None):
    items = [{"planned_item_id": i.id, "exercise_id": i.exercise_id, "name": i.exercise.name, "source_id": i.exercise.source_id,
              "is_bodyweight": i.exercise.is_bodyweight, "sets": i.sets, "reps": i.reps, "rest_seconds": i.rest_seconds,
              "notes": i.notes, "unit": i.unit, "superset": i.superset, "planned_weights": i.planned_weights}
             for i in day.items]
    items=apply_phase(items,phase)
    history=duration_history(items,timing_logs,timing_now) if timing_now is not None else None
    return {"id":day.id,"day_name":day.day_name,"day_order":day.day_order,"estimated_minutes":adaptive_minutes(items),
            **({"duration_history":history} if history is not None else {}),
            "exercises":items,**({"planned_round":round_number,"phase_label":phase["label"]} if phase else {})}


@app.get("/api/programs/{program_id}/calendar")
async def personal_program_calendar(program_id:int,tg:dict=Depends(telegram_user),session:AsyncSession=Depends(get_session)):
    from backend.core.training_calendar_projection import remaining_calendar
    user=await get_or_create_user(tg,session)
    program=await session.scalar(select(Program).where(Program.id==program_id,Program.owner_user_id==user.id)
        .options(selectinload(Program.days).selectinload(ProgramDay.items).selectinload(ProgramExercise.exercise)))
    if program is None or not program.cycle_weeks:
        raise HTTPException(404,"Адаптивная программа не найдена")
    now=clock.now()
    progress,last=await stored_cycle(session,user,program,now)
    assignment=assignment_view(program.training_schedule,program.training_assignment_state,progress,now.date(),last) if program.training_schedule else {}
    days=[program_day_out(d) for d in program.days]
    catalog={i.exercise_id:i.exercise for d in program.days for i in d.items}
    return remaining_calendar(days,program.cycle_weeks,phases_of(program),progress["completed_by_day"],
                              program.training_schedule,now.date(),assignment.get("next_date"),catalog)


@app.get("/api/programs")
async def list_programs(tg: dict | None = Depends(optional_telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session) if tg else None
    access = Program.owner_user_id.is_(None)
    if user:
        access = access | (Program.owner_user_id == user.id)
    rows = (await session.scalars(
        select(Program)
        .where(access, Program.archived_at.is_(None))
        .options(selectinload(Program.days).selectinload(ProgramDay.items).selectinload(ProgramExercise.exercise))
        .order_by(Program.id)
    )).all()
    cycles = {p.id: p for p in rows if user and p.owner_user_id == user.id and p.cycle_weeks}
    progress, schedules, timing_by_day = {}, {}, {}
    timing_now = None
    if cycles:
        clock.use_tz(user.device_tz)
        now = clock.now()
        timing_now = now
        day_to_program = {d.id: p.id for p in cycles.values() for d in p.days}
        logs = (await session.scalars(select(WorkoutLog).where(
            WorkoutLog.program_day_id.in_(day_to_program), WorkoutLog.user_id == user.id,
            WorkoutLog.completed_at <= now,
        ).order_by(WorkoutLog.completed_at, WorkoutLog.id).options(selectinload(WorkoutLog.sets)))).all()
        by_program = {pid: [] for pid in cycles}
        for log in logs:
            by_program[day_to_program[log.program_day_id]].append(log)
            timing_by_day.setdefault(log.program_day_id,[]).append(log)
        for pid, p in cycles.items():
            progress[pid], last = cycle_progress([d.id for d in p.days], p.cycle_weeks, completion_rows(p.days, by_program[pid]), now.tzinfo,include_dates=True)
            if p.training_schedule:
                assignment=assignment_view(p.training_schedule,p.training_assignment_state,progress[pid],now.date(),last)
                assignment["performed_today"]=now.date().isoformat() in progress[pid]["performed_dates"]
                schedules[pid] = {**p.training_schedule, "next_date":assignment["next_date"], "assignment":assignment}
            progress[pid].pop("performed_dates",None)
    targets = {p.id: p.strength_target for p in rows if user and p.owner_user_id == user.id and p.strength_target}
    reached = set()
    if targets:
        done = (await session.execute(
            select(ProgramDay.program_id, WorkoutSet.exercise_id, WorkoutSet.reps,
                   func.max(WorkoutSet.weight_kg), func.min(WorkoutSet.weight_kg))
            .join(WorkoutLog, WorkoutLog.program_day_id == ProgramDay.id)
            .join(WorkoutSet, WorkoutSet.workout_log_id == WorkoutLog.id)
            .where(ProgramDay.program_id.in_(targets), WorkoutLog.user_id == user.id,
                   WorkoutLog.completed_at <= clock.now(), WorkoutSet.duration_seconds.is_(None),
                   WorkoutSet.reps.is_not(None), WorkoutSet.assistance.is_(None), WorkoutSet.exercise_id.in_({t["exercise_id"] for t in targets.values()}))
            .group_by(ProgramDay.program_id, WorkoutSet.exercise_id, WorkoutSet.reps)
        )).all()
        for pid, eid, reps, max_kg, min_kg in done:
            target = targets[pid]
            if eid == target["exercise_id"] and reps >= target["reps"] and (
                (target["weight_kg"] == 0 and min_kg == 0) or (target["weight_kg"] > 0 and max_kg >= target["weight_kg"])
            ):
                reached.add(pid)
    return [
        {
            "id": p.id, "name": p.name, "goal": p.goal, "level": p.level, "is_personal": p.owner_user_id is not None,
            "days_per_week": p.days_per_week, "description": p.description, "cycle": progress.get(p.id),
            **({"schedule": schedules[p.id]} if p.id in schedules else {}),
            "strength_target": ({**targets[p.id], "reached": p.id in reached} if p.id in targets else None),
            **({"training_context": p.training_context} if p.owner_user_id is not None and p.training_context else {}),
            "days": [program_day_out(d, phase_for(phases_of(p), min(p.cycle_weeks,(progress.get(p.id,{}).get("completed_by_day",{}).get(d.id,0)+1))) if phases_of(p) and p.cycle_weeks else None,
                        min(p.cycle_weeks,(progress.get(p.id,{}).get("completed_by_day",{}).get(d.id,0)+1)) if phases_of(p) and p.cycle_weeks else None, timing_by_day.get(d.id,()), timing_now) for d in p.days],
            **({"phase_prescriptions":[{**phase,"days":[program_day_out(d,phase,phase['from_round'],timing_by_day.get(d.id,()),timing_now) for d in p.days]} for phase in phases_of(p)]} if phases_of(p) else {}),
        }
        for p in rows
    ]


class PersonalExerciseIn(BaseModel):
    exercise_id: int
    sets: int = Field(ge=1, le=50)
    reps: str = Field(min_length=1, max_length=30)
    rest_seconds: int = Field(ge=0, le=3600)
    unit: Literal["reps", "seconds"] = "reps"
    superset: int | None = Field(default=None, ge=1, le=50)
    planned_weights: list[float | None] | None = Field(default=None, max_length=50)
    load_step_kg: float | None = Field(default=None, ge=0.5, le=5, allow_inf_nan=False)
    notes: str | None = Field(default=None, max_length=300)


class PersonalDayIn(BaseModel):
    id: int | None = None
    name: str = Field(min_length=1, max_length=100)
    exercises: list[PersonalExerciseIn] = Field(min_length=1, max_length=50)


class StrengthTargetIn(BaseModel):
    exercise_id: int = Field(gt=0)
    reps: int = Field(ge=1, le=30)
    weight_kg: float = Field(ge=0, le=500, allow_inf_nan=False)


class TrainingScheduleIn(BaseModel):
    kind: Literal["weekly", "flexible", "2_2", "7_7"]
    anchor: date | None = None
    not_before: date | None = None
    weekdays: list[Annotated[int, Field(ge=0, le=6)]] | None = Field(default=None, max_length=4)
    sessions: int | None = Field(default=None, ge=2, le=4)

    @model_validator(mode="after")
    def valid_schedule(self):
        if self.kind == "weekly":
            valid = self.anchor is None and self.sessions is None and self.weekdays and 2 <= len(set(self.weekdays)) == len(self.weekdays) <= 4
        elif self.kind == "flexible":
            valid = self.weekdays is None and self.sessions is not None
        elif self.kind == "2_2":
            valid = self.anchor is not None and self.sessions is None and self.weekdays is None
        else:
            valid = self.anchor is not None and self.sessions is not None and self.weekdays is None
        if not valid or any(d is not None and not date(2000,1,1) <= d <= date(2100,1,1) for d in (self.anchor, self.not_before)):
            raise ValueError("Проверь режим, первый выходной и число тренировок")
        return self

    def config(self):
        return self.model_dump(mode="json", exclude_none=True)


class MachineAccessIn(BaseModel):
    level: Literal["none", "few", "enough", "many"]
    types: list[str] = Field(default_factory=list, max_length=13)


class TrainingPreviewIn(TrainingIntakeIn):
    machine_access: MachineAccessIn | None = None
    session_minutes: Literal[20,30,45,60,90] | None = None
    schedule: TrainingScheduleIn | None = None
    goal: Literal["lose_fat", "gain_muscle", "maintain", "recompose"]
    equipment: list[str] = Field(max_length=20)
    cycle_weeks: Literal[4, 8, 12] = 8
    barbell_step_kg: float | None = Field(default=None, ge=0.5, le=5, allow_inf_nan=False)
    equipment_steps: dict[Literal["dumbbell","kettlebell","machine","added_weight"], Annotated[float,Field(ge=0.5,le=5,allow_inf_nan=False)]] = Field(default_factory=dict,max_length=4)


class PersonalProgramIn(BaseModel):
    activate: bool = False
    schedule: TrainingScheduleIn | None = None
    training_intake: TrainingIntakeIn | None = None
    training_request: TrainingPreviewIn | None = None
    source_program_id: int | None = Field(default=None,gt=0)
    adaptive: bool = False
    cycle_weeks: Literal[4, 8, 12] | None = None
    strength_target: StrengthTargetIn | None = None
    name: str = Field(min_length=1, max_length=200)
    days: list[PersonalDayIn] = Field(min_length=1, max_length=14)


def check_training_draft(submitted: PersonalProgramIn, expected: PersonalProgramIn):
    if (submitted.days!=expected.days or submitted.cycle_weeks!=expected.cycle_weeks or
        submitted.schedule!=expected.schedule or submitted.strength_target!=expected.strength_target):
        raise HTTPException(409,"План изменился: заново сформируй и проверь программу перед сохранением")


async def verify_training_draft(body,user,session,tg):
    if body.training_request:
        profile = await session.get(Profile,user.id)
        exercises = (await session.scalars(select(Exercise).where(Exercise.owner_user_id.is_(None)))).all()
        plan=compute_training_preview(profile,exercises,body.training_request,tg.get("tz") or user.device_tz)
        expected=PersonalProgramIn(name=body.name,adaptive=True,cycle_weeks=plan["cycle_weeks"],
                                  schedule=plan.get("schedule"),strength_target=plan.get("strength_target"),days=plan["days"])
        check_training_draft(body,expected)
        intake=TrainingIntakeIn.model_validate(body.training_request.model_dump())
        if body.training_intake is not None and body.training_intake!=intake:
            raise HTTPException(409,"Данные цели изменились: сформируй план заново")
        body.training_intake=intake
        return {"origin":"verified_preview","rule_version":"2026-12-25-v4","request":plan["training_request"],
                "experience":getattr(profile,"experience",None) or "beginner","session_minutes":body.training_request.session_minutes or profile.session_minutes or 45,
                "profile_equipment":sorted(profile.equipment or []),"profile_session_minutes":profile.session_minutes,
                "profile_conditions":training_profile_conditions(profile),
                "phase_plan":plan["phase_plan"],
                "quality":{k:v for k,v in plan["quality"].items() if k!="calendar_volume"}},plan["explanation"]
    if body.source_program_id:
        review=await program_block_review(body.source_program_id,tg,session)
        if not review.get("draft"):
            raise HTTPException(409,"Этот блок уже не требует продолжения: выбери новую цель")
        expected=PersonalProgramIn(**review["draft"])
        check_training_draft(body,expected)
        source=await session.get(Program,body.source_program_id)
        context=source.training_context or {}
        from collections import Counter
        from backend.core.training_quality import ROLE_BY_SOURCE
        by_id={e.id:e for e in (await session.scalars(select(Exercise).where(Exercise.id.in_({i.exercise_id for d in body.days for i in d.exercises})))).all()}
        volume=Counter()
        for day in body.days:
            for item in day.exercises:
                role=ROLE_BY_SOURCE.get(by_id[item.exercise_id].source_id) if item.exercise_id in by_id else None
                if role: volume[role]+=item.sets
        old_quality=context.get('quality') or {}
        new_quality={**old_quality,'sets_per_rotation':dict(volume),'limitations':old_quality.get('limitations',[])}
        return {"origin":"verified_review","rule_version":context.get("rule_version","2026-12-24"),"source_program_id":source.id,
                "parent_origin":context.get("origin","legacy_unverified"),"experience":source.level,
                **({"session_minutes":context["session_minutes"]} if context.get("session_minutes") else {}),
                **({"request":context["request"]} if "request" in context else {}),
                **({"profile_equipment":context["profile_equipment"]} if "profile_equipment" in context else {}),
                **({"profile_session_minutes":context["profile_session_minutes"]} if "profile_session_minutes" in context else {}),
                **({"profile_conditions":context["profile_conditions"]} if "profile_conditions" in context else {}),
                "quality":new_quality,
                **({"phase_plan":context["phase_plan"]} if "phase_plan" in context else {})},source.description
    # Older app/test clients remain compatible; never claim an unaudited draft was checked.
    return {"origin":"legacy_unverified"},None


async def save_personal_program(body: PersonalProgramIn, user: User, session: AsyncSession, tg: dict, program: Program | None = None):
    context=None
    description=None
    if body.activate and (program is not None or not body.adaptive or not (body.training_request or body.source_program_id)):
        raise HTTPException(422,"Активировать можно только новый подтверждённый план")
    if body.training_request and body.source_program_id:
        raise HTTPException(422,"Укажи либо новый план, либо исходный блок")
    if (body.training_request or body.source_program_id) and (not body.adaptive or not body.cycle_weeks or program is not None):
        raise HTTPException(422,"Подтверждённый план сохраняется отдельной программой")
    if body.adaptive and program is None:
        require_pro(user, "персональной программы")
        if body.source_program_id:
            # Serialise retries of the same review; do not make duplicate cycles.
            await session.scalar(select(User.id).where(User.id==user.id).with_for_update())
            existing=await session.scalar(select(Program.id).where(Program.owner_user_id==user.id,
                Program.training_context["source_program_id"].as_integer()==body.source_program_id).limit(1))
            if existing is not None:
                if body.activate:
                    user.program_id=existing
                    await session.commit()
                rows=await list_programs(tg=tg,session=session)
                return next(p for p in rows if p["id"]==existing)
        context,description=await verify_training_draft(body,user,session,tg)
    if any(e.planned_weights is not None and (len(e.planned_weights) != e.sets or any(w is not None and not 0 <= w <= 500 for w in e.planned_weights)) for d in body.days for e in d.exercises):
        raise HTTPException(422, "Проверь веса подходов")
    if body.adaptive and body.cycle_weeks and not 2 <= len(body.days) <= 4:
        raise HTTPException(422, "Для цикла нужно от 2 до 4 разных дней")
    if body.schedule and (not body.adaptive or not body.cycle_weeks or schedule_slots(body.schedule.config()) != len(body.days)):
        raise HTTPException(422, "График должен соответствовать числу тренировок в цикле")
    ids = {item.exercise_id for day in body.days for item in day.exercises}
    if body.strength_target:
        target = body.strength_target
        if not body.adaptive:
            raise HTTPException(422, "Движение силовой цели должно входить в план")
        if target.exercise_id not in ids:
            # A strict target can be measured separately from a preparatory exercise.
            # Only known catalog pairs are permitted; arbitrary unrelated targets are rejected.
            strict = await session.get(Exercise, target.exercise_id)
            pair = {PULLUPS:[ASSISTED], PUSHUPS:[WALL,INCLINE], DIPS:[WALL]}
            sources = pair.get(strict.source_id) if strict and strict.owner_user_id is None else None
            prep = await session.scalar(select(Exercise.id).where(
                Exercise.id.in_(ids), Exercise.source_id.in_(sources), Exercise.owner_user_id.is_(None)).limit(1)) if sources else None
            if not (prep and target.weight_kg==0):
                raise HTTPException(422, "Движение силовой цели должно входить в план")
    existing = set((await session.scalars(select(Exercise.id).where(Exercise.id.in_(ids), (Exercise.owner_user_id.is_(None)) | (Exercise.owner_user_id == user.id)))).all())
    if ids != existing or not body.name.strip() or any(not d.name.strip() or any(not e.reps.strip() for e in d.exercises) for d in body.days):
        raise HTTPException(422, "Проверь название, упражнения и повторения")
    if body.training_intake and body.adaptive and program is None:
        profile = await session.get(Profile, user.id)
        if profile is not None:
            profile.training_intake = body.training_intake.model_dump()
    if program is None:
        program = Program(name=body.name.strip(), owner_user_id=user.id, goal="Своя программа", level="beginner", days_per_week=len(body.days), days=[])
        session.add(program)
    if body.adaptive and program.id is None:
        program.goal = ADAPTIVE_PROGRAM
        program.cycle_weeks = body.cycle_weeks
        program.training_schedule = body.schedule.config() if body.schedule else None
        if program.training_schedule and program.training_schedule["kind"]=="flexible" and not program.training_schedule.get("anchor"):
            clock.use_tz(user.device_tz)
            program.training_schedule={**program.training_schedule,"anchor":clock.today().isoformat()}
        if program.training_schedule:
            clock.use_tz(user.device_tz)
            program.training_assignment_state={"since":clock.today().isoformat(),"started_on":clock.today().isoformat(),"events":[]}
        program.strength_target = body.strength_target.model_dump() if body.strength_target else None
        program.training_context=context
        if context and context.get("experience"):
            program.level=context["experience"]
        if description:
            program.description=description
    elif program.goal == ADAPTIVE_PROGRAM:
        # Edited days no longer share the same prescription as older log entries.
        program.goal = "Своя программа"
        program.cycle_weeks = None
        program.training_schedule = None
        program.strength_target = None
        program.training_context = None
        program.description = None
    program.name = body.name.strip()
    program.days_per_week = len(body.days)
    existing_days = {day.id: day for day in program.days}
    requested_ids = [day.id for day in body.days if day.id is not None]
    if len(requested_ids) != len(set(requested_ids)) or any(day_id not in existing_days for day_id in requested_ids):
        raise HTTPException(422, "Тренировка не найдена в программе")
    for index, day_data in enumerate(body.days):
        if day_data.id is not None:
            day = existing_days[day_data.id]
            day.items.clear()
            await session.flush()
        else:
            day = ProgramDay(day_name=day_data.name.strip(), day_order=index + 1, items=[])
            program.days.append(day)
        day.day_name, day.day_order = day_data.name.strip(), index + 1
        for pos, item in enumerate(day_data.exercises, 1):
            day.items.append(ProgramExercise(exercise_id=item.exercise_id, sets=item.sets, reps=item.reps.strip(), rest_seconds=item.rest_seconds, position=pos, unit=item.unit, superset=item.superset, notes=item.notes, planned_weights=item.planned_weights, load_step_kg=item.load_step_kg if program.goal == ADAPTIVE_PROGRAM else None))
    for day in existing_days.values():
        if day.id not in requested_ids:
            program.days.remove(day)
    if body.activate:
        await session.flush()
        user.program_id=program.id
    await session.commit()
    rows = await list_programs(tg=tg, session=session)
    return next(p for p in rows if p["id"] == program.id)


@app.post("/api/programs")
async def create_personal_program(body: PersonalProgramIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    return await save_personal_program(body, await get_or_create_user(tg, session), session, tg)




def compute_training_preview(profile, exercises, body: TrainingPreviewIn, tz=None):
    """Single authoritative engine for read-only preview and confirmed save."""
    if profile is None:
        raise HTTPException(422, "Сначала заполни анкету")
    birth_year = getattr(profile, "birth_year", None)
    if birth_year is not None and date.today().year - birth_year <= 18:
        raise HTTPException(422, "Тестовый подбор пока доступен только для взрослых")
    try:
        clock.use_tz(tz)
        config = body.schedule.config() if body.schedule else None
        if config is None:
            days=list(profile.training_days or [])
            count=len(days) or profile.sessions_per_week or 3
            if 2<=count<=4:
                config={"kind":"weekly","weekdays":days} if days else {"kind":"flexible","sessions":count}
        if config and config["kind"]=="flexible" and not config.get("anchor"):
            config["anchor"]=clock.today().isoformat()
        plan = build_preview(profile, exercises, goal=body.goal, priority=body.priority, equipment=set(body.equipment),
                             cycle_weeks=body.cycle_weeks, barbell_step_kg=body.barbell_step_kg,
                             target_reps=body.target_reps, target_weight_kg=body.target_weight_kg,
                             benchmarks=body.model_dump()["benchmarks"],
                             session_count=schedule_slots(config) if config else None,session_minutes=body.session_minutes,
                             machine_access=body.machine_access.model_dump() if body.machine_access else None,equipment_steps=body.equipment_steps,
                             athlete_load=body.athlete_load.model_dump(exclude_none=True) if body.athlete_load else None)
        if config:
            plan["schedule"] = config
            plan["schedule_dates"] = [d.isoformat() for d in upcoming_dates(config, clock.today(), len(plan["days"]))]
            calendar_quality(plan, config, clock.today(),catalog={e.id:e for e in exercises})
        profile_goal={"fat_loss":"lose_fat","weight_loss":"lose_fat","muscle_gain":"gain_muscle","mass_gain":"gain_muscle","maintenance":"maintain"}.get(getattr(profile,"goal",None))
        if profile_goal and profile_goal!=body.goal:
            plan["explanation"] += " Цель тренировки не меняет питание автоматически: если хочешь изменить норму калорий, уточни цель в профиле."
        plan["training_request"]={**body.model_dump(mode="json",exclude_none=True),**({"schedule":config} if config else {}),
            "session_minutes":body.session_minutes or profile.session_minutes or 45}
        return plan
    except IntentError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.post("/api/programs/generate/preview")
async def preview_training_intent(body: TrainingPreviewIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await session.scalar(select(User).where(User.telegram_id == int(tg["id"])))
    if user is None:
        raise HTTPException(403, "Для персональной программы нужна активная подписка Nextly Pro")
    require_pro(user, "персональной программы")
    profile = await session.get(Profile, user.id)
    exercises = (await session.scalars(select(Exercise).where(Exercise.owner_user_id.is_(None)))).all()
    return compute_training_preview(profile,exercises,body,tg.get("tz"))


def cardio_sensitive_lift(source_id):
    # Curated movement roles only: no inferred upper-body fatigue or keyword matching.
    from backend.core.training_quality import ROLE_BY_SOURCE
    return ROLE_BY_SOURCE.get(source_id) in {'knee','hip','hamstrings','glutes','calves'}


async def recent_leg_cardio_hold(session,user,now,source_ids):
    # Owner is the signed user already resolved by the caller. No consent means
    # no processing of this auxiliary private journal. No data ≠ rested.
    if not getattr(user,'consent_at',None) or not legal.agreed(user) or not any(cardio_sensitive_lift(s) for s in source_ids):
        return False
    from backend.core.activity_history import recent_hard_leg_cardio
    evidence=await recent_hard_leg_cardio(session,user.id,now.astimezone(timezone.utc),window_hours=24)
    # Product precaution, not a medical cutoff: at least one individual
    # session of 10 minutes, not an aggregate that can inflate duplicates.
    return any(e['duration_seconds']>=600 for e in evidence['events'])


@app.get("/api/programs/{program_id}/days/{day_id}/feedback")
async def day_training_feedback(program_id: int, day_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await session.scalar(select(User).where(User.telegram_id == int(tg["id"])))
    if user is None:
        raise HTTPException(404, "День программы не найден")
    user_id = user.id
    day = await session.scalar(
        select(ProgramDay).join(Program).where(ProgramDay.id == day_id, Program.id == program_id,
                                              Program.owner_user_id == user_id, Program.goal == ADAPTIVE_PROGRAM)
        .options(selectinload(ProgramDay.items).selectinload(ProgramExercise.exercise))
    )
    if day is None:
        raise HTTPException(404, "День программы не найден")
    clock.use_tz(tg.get("tz") if clock.valid(tg.get("tz")) else user.device_tz)
    now = clock.now()
    logs = (await session.scalars(select(WorkoutLog).where(WorkoutLog.user_id == user_id, WorkoutLog.program_day_id == day_id,
                                                          WorkoutLog.completed_at<=now)
                                  .order_by(WorkoutLog.completed_at.desc(), WorkoutLog.id.desc())
                                  .limit(6).options(selectinload(WorkoutLog.sets)))).all()
    program = await session.get(Program,program_id)
    from backend.database.models import DailyCheckin
    checkin=await session.get(DailyCheckin,(user_id,now.date()))
    gap=comparison_gap(program.training_schedule if program else None)
    context=(getattr(program,'training_context',None) or {}) if program else {}
    if context.get('request'):
        profile=await session.get(Profile,user_id)
        if changed:=conditions_changed(profile,context):
            return [{'exercise_id':i.exercise_id,'code':'review_required','message':changed+' Автоматическую нагрузку не назначаем.','next_target':None} for i in day.items]
    phase=None
    if program and phases_of(program) and program.cycle_weeks:
        progress,_=await stored_cycle(session,user,program,now)
        phase=phase_for(phases_of(program),min(program.cycle_weeks,progress['completed_by_day'].get(day_id,0)+1))
    # Only completed, owned repetition sets from the last two rolling weeks.
    # Count actual work across every program and manual workout, not the plan.
    actual_rows=(await session.execute(select(WorkoutLog.completed_at,WorkoutLog.id,
        WorkoutLog.program_day_id.is_distinct_from(day_id),WorkoutLog.effort,WorkoutSet.exercise_id,
        WorkoutSet.set_number,WorkoutSet.planned_item_id,WorkoutSet.effort)
        .join(WorkoutSet,WorkoutSet.workout_log_id==WorkoutLog.id)
        .where(WorkoutLog.user_id==user_id,WorkoutLog.completed_at>now-timedelta(days=14),
               WorkoutLog.completed_at<=now,WorkoutSet.exercise_id.in_([i.exercise_id for i in day.items]),
               WorkoutSet.reps>0,WorkoutSet.duration_seconds.is_(None)))).all()
    actual=[{'at':at,'log_id':lid,'other_day':other,'exercise_id':eid,'number':number,
             'planned_item_id':slot,'effort':'hard' if workout_effort=='hard' or effort=='hard' else effort}
            for at,lid,other,workout_effort,eid,number,slot,effort in actual_rows]
    # Same-day duplicate logs and other assignments both contribute fatigue.
    # The latest comparable session still controls regression in decide().
    recent=actual
    cross_logs=[]
    if context.get("request") and len(logs)==1:
        # A previous verified block or another day of this owned program can
        # supply a baseline only if the immutable exercise prescription matches.
        program_ids=[program_id]
        source=context.get("source_program_id")
        if context.get("origin")=="verified_review" and isinstance(source,int) and source>0:
            program_ids.append(source)
        cross_logs=(await session.scalars(select(WorkoutLog).join(ProgramDay,WorkoutLog.program_day_id==ProgramDay.id)
            .join(Program,ProgramDay.program_id==Program.id)
            .where(WorkoutLog.user_id==user_id,Program.owner_user_id==user_id,Program.id.in_(program_ids),
                   WorkoutLog.program_day_id!=day_id,WorkoutLog.completed_at<logs[0].completed_at,
                   WorkoutLog.completed_at>now-timedelta(days=gap),WorkoutLog.plan_snapshot.is_not(None))
            .order_by(WorkoutLog.completed_at.desc(),WorkoutLog.id.desc()).limit(24)
            .options(selectinload(WorkoutLog.sets)))).all()
    cardio=await recent_leg_cardio_hold(session,user,now,[i.exercise.source_id for i in day.items])
    out = []
    for item in day.items:
        cardio_for_item=cardio and cardio_sensitive_lift(item.exercise.source_id)
        hold_reason=progression_hold(item.exercise_id,now,recent,phase)
        if cardio_for_item and hold_reason is None:
            hold_reason='cardio_hold'
        band = item.exercise.source_id == ASSISTED
        # Other types of assistance, circuits and timed sets remain incomparable.
        if item.unit != "reps" or item.superset or (not band and set(item.exercise.equipment or []) & {"Резина", "Эспандер"}):
            continue
        if (not band and "assist" in (item.exercise.source_id or "").lower()) or sum(i.exercise_id == item.exercise_id for i in day.items) != 1:
            continue
        base={'exercise_id':item.exercise_id,'source_id':item.exercise.source_id,'sets':item.sets,'reps':item.reps,'unit':item.unit,
              'rest_seconds':getattr(item,'rest_seconds',None),'superset':item.superset,'notes':getattr(item,'notes',None),
              'planned_weights':getattr(item,'planned_weights',None)}
        prescription=apply_phase([base],phase)[0]
        planned_count=prescription['sets']
        planned_reps=prescription['reps']
        workload={**recent_workload(item.exercise_id,now,actual),'planned_sets':planned_count}
        def recorded_prescription(log):
            return next((x for x in (getattr(log,'plan_snapshot',None) or []) if x['planned_item_id']==getattr(item,'id',None)),base)
        events = [dict(at=log.completed_at, bodyweight_kg=getattr(log,"bodyweight_kg",None), prescribed_count=recorded_prescription(log)['sets'],prescribed_reps=recorded_prescription(log)['reps'],sets=[
            dict(number=x.set_number, reps=x.reps, duration=x.duration_seconds, weight=x.weight_kg, assistance=getattr(x, "assistance", None),
                 effort="hard" if log.effort == "hard" else x.effort)
            for x in log.sets if x.exercise_id == item.exercise_id and (getattr(x,"planned_item_id",None) is None or getattr(x,"planned_item_id",None)==getattr(item,"id",None))
        ]) for log in logs]
        starter=getattr(item,"planned_weights",None)
        confirmed_starter=bool(starter and len(starter)==item.sets and all(isinstance(w,(int,float)) and 0<w<=500 for w in starter))
        if phase and events and (events[0]['prescribed_count']!=planned_count or events[0]['prescribed_reps']!=planned_reps):
            # The latest dose is from a different phase. Do not fabricate an
            # improvement based on fewer/more sets. Carry a verified, comparable
            # observed load only as a conservative starting point, not a raise.
            from backend.core.training_phases import phase_starter_weights, phase_observation_status
            target=None
            sleep_hold=bool(checkin and checkin.sleep==1)
            added_volume=planned_count>events[0]['prescribed_count']
            if not band and hold_reason not in {'recent_hard_hold','weekly_recovery_hold'} and not (added_volume and (sleep_hold or cardio_for_item)):
                weights=phase_starter_weights(events[0],planned_count,planned_reps,now,gap,item.exercise.is_bodyweight)
                match=re.fullmatch(r'\s*(\d+)(?:\s*[-–—]\s*(\d+))?\s*',planned_reps)
                if match and weights is not None:
                    target=({'weight_kg':weights[0]} if len(set(weights))==1 else {'weights_kg':weights}) | {'reps':[int(match[1])]*planned_count}
            message='Изменилось назначение подходов или повторений. Начни новую фазу без автоматической прибавки; уточни усилие.'
            if target is None and not band:
                observation=phase_observation_status(events[0])
                if hold_reason in {'recent_hard_hold','weekly_recovery_hold'}:
                    message+=' Недавние тяжёлые записи: рабочий вес нужно указать по факту.'
                elif added_volume and (sleep_hold or cardio_for_item):
                    message+=' Подходов стало больше; прежний вес не подставляем автоматически.'
                elif observation in {'hard','below_range','insufficient'}:
                    message+=' Последняя запись была тяжёлой, неполной или ниже назначенных повторов; уточни рабочий вес.'
                elif added_volume and events[0]['sets'] and max(events[0]['sets'],key=lambda x:x['number']).get('effort') not in ('easy','ok'):
                    message+=' Усилие последнего подхода не отмечено. При увеличении объёма рабочий вес уточни по факту.'
                else:
                    message+=' Не удалось надёжно перенести рабочий вес по журналу; укажи его самостоятельно.'
            if sleep_hold:
                message+=' Сегодня отмечен короткий сон; не увеличивай нагрузку при усталости.'
            if cardio_for_item:
                message+=' Учтено недавнее интенсивное кардио на ноги; при усталости выбери посильный более лёгкий вариант.'
            out.append({'exercise_id':item.exercise_id,'code':'phase_transition','message':message,'next_target':target,'workload':workload})
            continue
        from backend.core.training_phases import contiguous_prescription_history
        events=contiguous_prescription_history(events,planned_count,planned_reps)
        cross_used=False
        if cross_logs and local_observation_allows_cross(events,planned_count) and comparable_cross_history(prescription,logs,now):
            latest=events[0]['at']
            candidates=comparable_cross_history(prescription,cross_logs,latest)
            # Multiple sessions on a day are a single observation.
            prior=next((e for e in candidates if e['at'].astimezone(now.tzinfo).date()<latest.astimezone(now.tzinfo).date()),None)
            if prior:
                events.append(prior);cross_used=True
        if advice := training_feedback(planned_reps, planned_count, events, now,
                load_step_kg=getattr(item, "load_step_kg", None), band_assisted=band,
                requires_external_load=not item.exercise.is_bodyweight and not band,max_gap_days=gap,
                bodyweight_progression=item.exercise.source_id in {"Pushups", "Incline_Push-Up", "NEXTLY_Wall_Pushup", "Pullups", "Parallel_Bar_Dip"},
                weighted_bodyweight_comparable=item.exercise.source_id in {"Pullups","Parallel_Bar_Dip"},
                skill_stage={WALL:"wall",INCLINE:"incline"}.get(item.exercise.source_id),allow_increase=progression_allowed(program),confirmed_starter=confirmed_starter,
                suppress_increase=bool(checkin and checkin.sleep==1),hold_reason=hold_reason):
            if cross_used:
                advice={**advice,"message":"Учтена сопоставимая запись другого назначения. "+advice["message"]}
            if cardio_for_item and advice['code']!='cardio_hold':
                advice={**advice,'message':advice['message']+' Учтено недавнее интенсивное кардио на ноги; при усталости выбери посильный более лёгкий вариант.'}
            out.append({"exercise_id": item.exercise_id, **advice,"workload":workload})
    return out


@app.get("/api/programs/{program_id}/block-review")
async def program_block_review(program_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await session.scalar(select(User).where(User.telegram_id == int(tg["id"])))
    if user is None:
        raise HTTPException(404, "Программа не найдена")
    program = await session.scalar(select(Program).where(
        Program.id == program_id, Program.owner_user_id == user.id, Program.goal == ADAPTIVE_PROGRAM
    ).options(selectinload(Program.days).selectinload(ProgramDay.items).selectinload(ProgramExercise.exercise)))
    if program is None or not program.cycle_weeks:
        raise HTTPException(404, "Адаптивная программа не найдена")
    clock.use_tz(user.device_tz)
    now = clock.now()
    logs = (await session.scalars(select(WorkoutLog).where(
        WorkoutLog.user_id == user.id, WorkoutLog.program_day_id.in_([d.id for d in program.days]),
        WorkoutLog.completed_at <= now
    ).order_by(WorkoutLog.completed_at, WorkoutLog.id).options(selectinload(WorkoutLog.sets)))).all()
    progress, last_completed = cycle_progress([d.id for d in program.days], program.cycle_weeks,
        completion_rows(program.days, logs), now.tzinfo)
    completed = progress["next_day_id"] is None
    target = program.strength_target
    reached = bool(target and any(
        s.exercise_id == target["exercise_id"] and s.duration_seconds is None and not s.assistance
        and s.reps is not None and s.reps >= target["reps"]
        and (s.weight_kg == 0 if target["weight_kg"] == 0 else s.weight_kg >= target["weight_kg"])
        for log in logs for s in log.sets))
    if not completed and not reached:
        raise HTTPException(409, "Блок ещё не завершён")
    data = {"name": program.name, "cycle_weeks": program.cycle_weeks, "schedule": program.training_schedule,
            "strength_target": target, "days": [],"allow_increase":progression_allowed(program)}
    cardio=await recent_leg_cardio_hold(session,user,now,[i.exercise.source_id for d in program.days for i in d.items])
    by_day = {}
    latest_phase_by_item={}
    def phase_event(log,item,snapshot):
        return {"exercise_id": item["exercise_id"], "at": log.completed_at,
                "prescribed_count":snapshot['sets'],"prescribed_reps":snapshot['reps'],
                "bodyweight_kg":getattr(log,"bodyweight_kg",None), "sets": [
                    {"number": x.set_number, "reps": x.reps, "duration": x.duration_seconds, "weight": x.weight_kg,
                     "assistance": x.assistance, "effort": "hard" if log.effort == "hard" else x.effort}
                    for x in log.sets if x.exercise_id == item["exercise_id"] and (x.planned_item_id is None or x.planned_item_id==item["planned_item_id"])]}
    for day in program.days:
        items = [{"planned_item_id":i.id,"exercise_id": i.exercise_id, "name": i.exercise.name, "source_id": i.exercise.source_id,
                  "equipment": i.exercise.equipment, "is_bodyweight": i.exercise.is_bodyweight,
                  "sets": i.sets, "reps": i.reps, "rest_seconds": i.rest_seconds, "unit": i.unit,
                  "superset": i.superset, "load_step_kg": i.load_step_kg, "notes": i.notes,
                  "hold_reason": 'cardio_hold' if cardio and cardio_sensitive_lift(i.exercise.source_id) else None} for i in day.items]
        data["days"].append({"id": day.id, "name": day.day_name, "exercises": items})
        by_day[day.id] = [
            {"exercise_id": item["exercise_id"], "at": log.completed_at, "bodyweight_kg":getattr(log,"bodyweight_kg",None), "sets": [
                {"number": x.set_number, "reps": x.reps, "duration": x.duration_seconds, "weight": x.weight_kg,
                 "assistance": x.assistance, "effort": "hard" if log.effort == "hard" else x.effort}
                for x in log.sets if x.exercise_id == item["exercise_id"] and (x.planned_item_id is None or x.planned_item_id==item["planned_item_id"])]}
            for log in logs if log.program_day_id == day.id for item in items
            if not log.plan_snapshot or any(x['planned_item_id']==item['planned_item_id'] and comparable_prescription(x,item) for x in log.plan_snapshot)
        ]
        latest=next((log for log in reversed(logs) if log.program_day_id==day.id and log.sets),None)
        if latest and latest.plan_snapshot:
            for item in items:
                snapshot=next((x for x in latest.plan_snapshot if x['planned_item_id']==item['planned_item_id']),None)
                if snapshot and not comparable_prescription(snapshot,item):
                    latest_phase_by_item[item['planned_item_id']]=phase_event(latest,item,snapshot)
    final_hard_by_day={}
    weekly_recovery_ids=set()
    if phases_of(program):
        for day in program.days:
            latest=next((log for log in reversed(logs) if log.program_day_id==day.id and log.sets),None)
            if latest:
                final_hard_by_day[day.id]={s.exercise_id for s in latest.sets if latest.effort=='hard' or s.effort=='hard'}
        # A movement can be overtaxed across different days in the same block.
        # Require actual logged repetition sets on two separate days, not one
        # duplicated workout. Never expand or rewrite a signed prescription.
        hard_events=[{'at':log.completed_at,'exercise_id':s.exercise_id,'effort':'hard'}
                     for log in logs if now-timedelta(days=7)<log.completed_at<=now
                     for s in log.sets if s.reps and s.reps>0 and s.duration_seconds is None
                     and (log.effort=='hard' or s.effort=='hard')]
        weekly_recovery_ids={e['exercise_id'] for e in hard_events
                             if progression_hold(e['exercise_id'],now,hard_events)=='weekly_recovery_hold'}
        if any(final_hard_by_day.values()) or weekly_recovery_ids:
            data['allow_increase']=False
    result = build_block_review(data, by_day, now, training_feedback, completed=completed, reached=reached)
    # A different final phase cannot prove progress against base working volume,
    # but a fresh verified observation can be a no-increase starter. Unknown
    # mixed-load slots remain manual. Never raise from old base evidence when a
    # recent changed-dose session was incomplete or missed its own rep range.
    if result['draft'] and latest_phase_by_item:
        from backend.core.training_phases import phase_observation_status, phase_starter_weights, constrain_phase_starter
        gap=comparison_gap(program.training_schedule)
        for di,day in enumerate(data['days']):
            for ei,item in enumerate(day['exercises']):
                event=latest_phase_by_item.get(item['planned_item_id'])
                if not event or item['unit']!='reps' or item['superset'] or not 0<=(now.date()-event['at'].astimezone(now.tzinfo).date()).days<gap:
                    continue
                summary=result['days'][di]['exercises'][ei]
                assigned=result['draft']['days'][di]['exercises'][ei]
                status=phase_observation_status(event)
                if status in {'below_range','insufficient'} and summary['code']!='not_comparable':
                    message='Последняя фаза не подтверждает полное выполнение назначенных повторов и подходов. Не прибавляем по более старой записи; уточни рабочую нагрузку.'
                    if summary['code'] in {'hard','recovery'}:
                        summary['message']+=' '+message
                    else:
                        summary.update(code=status,message=message)
                    assigned['planned_weights']=None
                    assigned['reps']=item['reps']
                elif status=='ok' and summary['code'] not in {'not_comparable','bodyweight_unknown'}:
                    # A repetition increase from an older dose is also stale.
                    assigned['reps']=item['reps']
                    weights=phase_starter_weights(event,assigned['sets'],assigned['reps'],now,gap,item['is_bodyweight'],allow_partial=True)
                    conservative=summary['code'] in {'hard','recovery'}
                    prior=assigned.get('planned_weights')
                    assigned['planned_weights']=None if conservative and prior is None else constrain_phase_starter(prior,weights)
                    message='Последняя фаза отличается по объёму или повторам. Не переносим более высокий старый вес; старт по подтверждённой нагрузке.' + (' Неизвестную нагрузку заполни по факту.' if not assigned['planned_weights'] or None in assigned['planned_weights'] else '')
                    if conservative:
                        summary['message']+=' '+message
                    else:
                        summary.update(code='phase_transition',message=message)
    # A hard final lighter session is informative even when its dose is not
    # directly comparable to the earlier working phase. Do not discard it.
    if result['draft'] and (any(final_hard_by_day.values()) or weekly_recovery_ids):
        for di,day in enumerate(data['days']):
            for ei,item in enumerate(day['exercises']):
                if item['exercise_id'] not in final_hard_by_day.get(day['id'],set()) and item['exercise_id'] not in weekly_recovery_ids:
                    continue
                summary=result['days'][di]['exercises'][ei]
                assigned=result['draft']['days'][di]['exercises'][ei]
                summary.update(code='recovery',message=('Два тяжёлых занятия с этим движением за последние 7 дней. ' if item['exercise_id'] in weekly_recovery_ids else 'Последнее занятие ощущалось тяжёлым. ')+'Предлагаем меньше рабочих подходов без автоматической прибавки; уточни нагрузку по факту.')
                assigned['sets']=min(assigned['sets'],max(1,item['sets']-1));assigned['planned_weights']=None
    if cardio:
        for di,day in enumerate(data['days']):
            for ei,item in enumerate(day['exercises']):
                summary=result['days'][di]['exercises'][ei]
                if item.get('hold_reason')=='cardio_hold' and summary['code']!='cardio_hold':
                    summary['message']+=' Учтено недавнее интенсивное кардио на ноги; при усталости выбери посильный более лёгкий вариант.'
    if reached and target:
        # Seed the next goal from a real completed set, never from the old goal
        # itself and never from an assisted or uncompleted attempt.
        exercise=await session.get(Exercise,target["exercise_id"])
        movement=BENCHMARK_KEYS.get(exercise.source_id) if exercise else None
        actual=next((x for log in reversed(logs) for x in log.sets if x.exercise_id==target["exercise_id"]
            and x.duration_seconds is None and not x.assistance and x.reps is not None and x.reps>=target["reps"]
            and (x.weight_kg==0 if target["weight_kg"]==0 else x.weight_kg>=target["weight_kg"])),None)
        if movement and actual and 1<=actual.reps<=100:
            observed={"reps":actual.reps}
            if movement in {"bench","squat","deadlift"}:
                observed["weight_kg"]=actual.weight_kg
            elif movement in {"pullups","dips"} and actual.weight_kg>0:
                observed["mode"]="weighted"; observed["weight_kg"]=actual.weight_kg
            else:
                observed["mode"]="bodyweight"
            result["next_intake"]={"priority":movement,"benchmarks":{movement:observed}}
    if result["draft"] is not None:
        # Validate the exact draft shape accepted by the existing create endpoint.
        profile = await session.get(Profile, user.id)
        context = program.training_context or {}
        if changed:=conditions_changed(profile,context):
            result["draft"]=None
            result["review_required"]=changed
            return result
        config = next_block_schedule(program.training_schedule, profile.training_days if profile else None,
            len(program.days), now.date(), last_completed)
        result["draft"]["schedule"] = config
        result["draft"]["source_program_id"]=program.id
        result["next_date"] = upcoming_dates(config, now.date(), 1)[0].isoformat()
        result["draft"] = PersonalProgramIn(**result["draft"]).model_dump(mode="json", exclude_none=True)
    return result


@app.post("/api/programs/generate", deprecated=True)
async def generate_program(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Compatibility for old clients; use the same audited role-based rules as preview.

    The old questionnaire cannot confirm racks, dips bars, or plate increments.
    Never infer them. New clients offer the explicit adaptive intake instead.
    """
    user = await get_or_create_user(tg, session)
    require_pro(user, "персональной программы")
    profile = await session.get(Profile, user.id)
    if profile is None:
        raise HTTPException(422, "Сначала заполни анкету")
    if date.today().year - profile.birth_year <= 18:
        raise HTTPException(422, "Автоматический подбор пока доступен только для взрослых")
    equipment = set().union(*(QUESTIONNAIRE_EQUIPMENT.get(c, set()) for c in profile.equipment or []))
    goal = {"fat_loss":"lose_fat", "weight_loss":"lose_fat", "muscle_gain":"gain_muscle", "mass_gain":"gain_muscle"}.get(profile.goal,"maintain")
    exercises = (await session.scalars(select(Exercise).where(Exercise.owner_user_id.is_(None)))).all()
    try:
        preview = build_preview(profile, exercises, goal=goal, priority="none", equipment=equipment)
    except IntentError as exc:
        raise HTTPException(422, str(exc)) from exc
    old = await session.scalar(select(Program).where(Program.owner_user_id == user.id, Program.goal == MARK)
        .options(selectinload(Program.days).selectinload(ProgramDay.items)))
    if old and await session.scalar(select(WorkoutLog.id).where(
        WorkoutLog.program_day_id.in_([d.id for d in old.days]), WorkoutLog.completed_at.is_(None)
    ).limit(1)) is not None:
        raise HTTPException(409, "Сначала заверши открытую тренировку")
    plan = {"name":"Моя программа под тебя", "days":preview["days"]}
    if old:
        for day, previous in zip(plan["days"], old.days):
            day["id"] = previous.id
    out = await save_personal_program(PersonalProgramIn(**plan), user, session, tg, old)
    program = await session.get(Program, out["id"])
    program.goal, program.level = MARK, training_level(profile)[0] or "beginner"
    limitations = " ".join(x["message"] for x in preview["quality"]["limitations"])
    program.description = f"{len(plan['days'])} трен. в неделю. {preview['explanation']} {limitations}".strip()
    user.program_id = program.id
    await session.commit()
    return {**out, "goal": MARK, "level": program.level, "description": program.description}


OPEN_WORKOUT = timedelta(hours=12)  # an older unfinished one was abandoned: it must not lock the schedule for good


class AssignmentDeferIn(BaseModel):
    action: Literal["skipped","rescheduled"]
    due_date: date
    day_id: int = Field(gt=0)
    round: int = Field(ge=1,le=12)
    client_request_id: UUID


@app.post("/api/programs/{program_id}/assignment/defer")
async def defer_training_assignment(program_id: int, body: AssignmentDeferIn, tg: dict=Depends(telegram_user),session: AsyncSession=Depends(get_session)):
    user=await get_or_create_user(tg,session)
    await session.scalar(select(User.id).where(User.id==user.id).with_for_update())
    program=await session.scalar(select(Program).where(Program.id==program_id,Program.owner_user_id==user.id,
        Program.goal==ADAPTIVE_PROGRAM).execution_options(populate_existing=True))
    if not program or not program.cycle_weeks or not program.training_schedule:
        raise HTTPException(404,"Расписание не найдено")
    clock.use_tz(user.device_tz)
    now=clock.now()
    state=program.training_assignment_state or {}
    rid=str(body.client_request_id)
    previous=next((e for e in state.get("events",[]) if e.get("request_id")==rid),None)
    if not previous and await session.scalar(select(WorkoutLog.id).where(WorkoutLog.user_id==user.id,
        WorkoutLog.program_day_id.in_(select(ProgramDay.id).where(ProgramDay.program_id==program.id)),
        WorkoutLog.completed_at.is_(None), WorkoutLog.started_at>now-OPEN_WORKOUT).limit(1)) is not None:
        raise HTTPException(409,"Сначала заверши открытую тренировку. Подходы не удаляются.")
    progress,last=await stored_cycle(session,user,program,now)
    try:
        program.training_assignment_state=defer_assignment(program.training_schedule,program.training_assignment_state,
            progress,now.date(),last,body.action,rid,body.due_date,body.day_id,body.round)
    except ValueError as exc:
        raise HTTPException(409,str(exc)) from exc
    await session.commit()
    rows=await list_programs(tg=tg,session=session)
    return next(p for p in rows if p["id"]==program_id)


@app.put("/api/programs/{program_id}/schedule")
async def reschedule_program(program_id: int, body: TrainingScheduleIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await session.scalar(select(User.id).where(User.id==user.id).with_for_update())
    program = await session.scalar(select(Program).where(Program.id == program_id, Program.owner_user_id == user.id,
        Program.goal == ADAPTIVE_PROGRAM).options(selectinload(Program.days)))
    if not program or not program.cycle_weeks:
        raise HTTPException(404, "Адаптивная программа не найдена")
    config = body.config()
    if config["kind"]=="flexible" and not config.get("anchor"):
        clock.use_tz(user.device_tz)
        previous=program.training_schedule or {}
        config["anchor"]=previous.get("anchor") if previous.get("kind")=="flexible" and previous.get("anchor") else clock.today().isoformat()
    if schedule_slots(config) != len(program.days):
        raise HTTPException(422, "Чтобы изменить число тренировок, собери новый план")
    if (program.training_schedule or {}).get("not_before"):
        config["not_before"] = max(config.get("not_before", ""), program.training_schedule["not_before"])
    clock.use_tz(user.device_tz)
    if config!=program.training_schedule and await session.scalar(select(WorkoutLog.id).where(WorkoutLog.user_id==user.id,
        WorkoutLog.program_day_id.in_([d.id for d in program.days]),WorkoutLog.completed_at.is_(None),WorkoutLog.started_at>clock.now()-OPEN_WORKOUT).limit(1)) is not None:
        raise HTTPException(409,"Сначала заверши открытую тренировку")
    progress,last=await stored_cycle(session,user,program,clock.now())
    program.training_assignment_state=change_assignment_schedule(program.training_schedule,config,program.training_assignment_state,progress,clock.today(),last)
    program.training_schedule = config
    await session.commit()
    rows = await list_programs(tg=tg, session=session)
    return next(p for p in rows if p["id"] == program_id)


@app.get("/api/programs/archive")
async def list_archived_programs(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """The owner can recover manual plans; never expose another user's archive."""
    user = await get_or_create_user(tg, session)
    rows = (await session.scalars(select(Program).where(Program.owner_user_id == user.id,
        Program.goal == "Своя программа", Program.archived_at.is_not(None)).order_by(Program.archived_at.desc(), Program.id))).all()
    return [{"id": p.id, "name": p.name, "days_per_week": p.days_per_week} for p in rows]


async def own_manual_program(program_id: int, tg: dict, session: AsyncSession):
    user = await get_or_create_user(tg, session)
    user = await session.scalar(select(User).where(User.id == user.id).with_for_update().execution_options(populate_existing=True))
    program = await session.scalar(select(Program).where(Program.id == program_id, Program.owner_user_id == user.id,
        Program.goal == "Своя программа").options(selectinload(Program.days).selectinload(ProgramDay.items).selectinload(ProgramExercise.exercise)))
    if program is None:
        raise HTTPException(404, "Программа не найдена")
    return user, program


@app.post("/api/programs/{program_id}/archive")
async def archive_personal_program(program_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Reversible state change, not deletion: no workout or set is erased."""
    user, program = await own_manual_program(program_id, tg, session)
    if program.archived_at is None:
        program.archived_at = datetime.now(timezone.utc)
    if user.program_id == program.id:
        user.program_id = None
    result = {"id": program.id, "program_id": user.program_id}
    await session.commit()
    return result


@app.post("/api/programs/{program_id}/restore")
async def restore_personal_program(program_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Restore without selecting the plan or altering recorded training."""
    _, program = await own_manual_program(program_id, tg, session)
    program.archived_at = None
    result = {"id": program.id, "name": program.name, "goal": program.goal, "level": program.level,
              "days_per_week": program.days_per_week, "description": program.description, "is_personal": True,
              "cycle": None, "strength_target": None, "days": [program_day_out(day) for day in program.days]}
    await session.commit()
    return result


@app.put("/api/programs/{program_id}")
async def edit_personal_program(program_id: int, body: PersonalProgramIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await session.scalar(select(User.id).where(User.id == user.id).with_for_update())
    program = await session.scalar(select(Program).where(Program.id == program_id, Program.owner_user_id == user.id,
        Program.archived_at.is_(None)).options(selectinload(Program.days).selectinload(ProgramDay.items)))
    if program is None:
        raise HTTPException(404, "Программа не найдена")
    return await save_personal_program(body, user, session, tg, program)


# ---- Food diary ----


class FoodLogIn(BaseModel):
    product_id: int
    amount_g: float = Field(gt=0, le=5000)
    # how the user counted it ("шт", "мл", "ст. л."...), shown in the diary; amount_g is what counts
    unit: str | None = Field(default=None, max_length=12)
    qty: float | None = Field(default=None, gt=0, le=5000)
    meal_type: Literal["breakfast", "lunch", "dinner", "snack"]
    snack_slot: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")  # which snack of the day
    day: date | None = None  # a past day of the diary (a forgotten dinner); default today
    client_request_id: UUID | None = None
    copy_from_log_id: int | None = Field(default=None, gt=0)


def snack_slot(meal_type: str, slot: str | None) -> str | None:
    """Snacks without an explicit slot start a new one at the current time; other meals have none."""
    return (slot or clock.now().strftime("%H:%M")) if meal_type == "snack" else None


BACKFILL_DAYS = 30
MEAL_HOUR = {"breakfast": "08:00", "lunch": "13:00", "dinner": "19:00", "snack": "16:00"}


def entry_time(day: date | None, meal_type: str, slot: str | None) -> tuple[dict, date]:
    """FoodLog fields that file an entry under `day` (None = now): past days get the meal's usual hour."""
    today = clock.today()
    if day is None or day == today:
        return {"snack_slot": snack_slot(meal_type, slot)}, today
    if not today - timedelta(days=BACKFILL_DAYS) <= day < today:
        raise HTTPException(422, f"Дописать можно только последние {BACKFILL_DAYS} дней")
    slot = (slot or MEAL_HOUR["snack"]) if meal_type == "snack" else None
    hh, mm = map(int, (slot or MEAL_HOUR[meal_type]).split(":"))
    return {"snack_slot": slot, "logged_at": clock.local_start(day) + timedelta(hours=hh, minutes=mm)}, day


async def meal_xp(session: AsyncSession, user: User, day: date, meal_type: str) -> int:
    """Today and yesterday earn XP (a forgotten dinner counts), from 50 kcal; see rewards.settle_meal_xp."""
    return await settle_meal_xp(session, user.id, day, meal_type)


def food_log_out(log: FoodLog) -> dict:
    snapshot = snapshot_of(log, log.product)
    p = SimpleNamespace(id=log.product_id, **snapshot)
    return {
        "id": log.id, "meal_type": log.meal_type, "snack_slot": log.snack_slot, "amount_g": log.amount_g, "logged_at": log.logged_at.isoformat(),
        "unit": log.unit, "qty": log.qty, "client_request_id": log.client_request_id,
        "product": product_out(p),
        **{k: round(v, 4) for k, v in amount_nutrients(snapshot, log.amount_g).items()},
    }


async def lock_food_request(session: AsyncSession, user_id: int, request_id: str):
    """Serialize each request and cancellation, including DELETE before POST."""
    await session.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(
        f"nextly-food-log:{user_id}:{request_id}", 0))))
    # Retain no deleted nutrition, only the request UUID; bounded cleanup.
    await session.execute(delete(FoodRequestCancellation).where(
        FoodRequestCancellation.user_id == user_id,
        FoodRequestCancellation.cancelled_at < func.now() - timedelta(days=60)))


async def remember_food_cancel(session: AsyncSession, user_id: int, request_id: str):
    await session.execute(insert(FoodRequestCancellation).values(user_id=user_id, request_id=request_id)
        .on_conflict_do_update(index_elements=["user_id","request_id"], set_={"cancelled_at":func.now()}))


@app.post("/api/food-logs")
async def add_food_log(body: FoodLogIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await economy_v2.lock_owner(session,user.id)
    request_id = str(body.client_request_id) if body.client_request_id else None
    data = body.model_dump(exclude={"day", "client_request_id", "copy_from_log_id"})
    if request_id:
        await lock_food_request(session, user.id, request_id)
        if await session.get(FoodRequestCancellation, (user.id, request_id)):
            raise HTTPException(410, "Запись уже отменена")
        existing = await session.scalar(select(FoodLog).options(selectinload(FoodLog.product)).where(
            FoodLog.user_id == user.id, FoodLog.client_request_id == request_id))
        if existing is not None:
            if (any(getattr(existing, field) != value for field, value in data.items() if field != "snack_slot")
                    or (body.snack_slot is not None and body.meal_type == "snack" and existing.snack_slot != body.snack_slot)
                    or (body.day is not None and clock.local(existing.logged_at).date() != body.day)):
                raise HTTPException(409, "Этот запрос уже использован для другой записи")
            return {**food_log_out(existing), "xp_awarded": 0}
    product = await session.get(Product, body.product_id)
    if product is None or product.owner_user_id not in (None, user.id):
        raise HTTPException(404, "Продукт не найден")
    snapshot = snapshot_product(product)
    if body.copy_from_log_id is not None:
        source = await session.scalar(select(FoodLog).where(FoodLog.id == body.copy_from_log_id,
            FoodLog.user_id == user.id, FoodLog.product_id == body.product_id))
        if source is None:
            raise HTTPException(404, "Запись не найдена")
        snapshot = snapshot_of(source, product)
    validate_counted(product_out(SimpleNamespace(id=product.id, **snapshot)), body.amount_g, body.unit, body.qty)
    when, day = entry_time(body.day, body.meal_type, body.snack_slot)
    values = {**data, **when, "user_id": user.id, "nutrition_snapshot": snapshot, "client_request_id":request_id}
    row = FoodLog(**values, product=product)
    session.add(row)
    await session.flush()
    # XP and the new diary row commit together while the request lock is held.
    xp = await settle_meal_xp(session, user.id, day, row.meal_type, commit=False)
    out = {**food_log_out(row), "xp_awarded": xp}
    await session.commit()
    return out


@app.get("/api/food-logs")
async def get_food_logs(
    day: date | None = None, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)
):
    """Entries and totals for one day (default: today)."""
    user = await get_or_create_user(tg, session)
    day = day or clock.today()
    # Day bounds computed in Python in the user's timezone, not func.date(): the DB may run in UTC.
    start = clock.local_start(day)
    rows = await session.scalars(
        select(FoodLog)
        .options(selectinload(FoodLog.product))
        .where(FoodLog.user_id == user.id, FoodLog.logged_at >= start, FoodLog.logged_at < start + timedelta(days=1))
        .order_by(FoodLog.logged_at, FoodLog.id)
    )
    logs = list(rows)
    items = [food_log_out(log) for log in logs]
    totals = day_totals([amount_nutrients(snapshot_of(log, log.product), log.amount_g) for log in logs])
    return {"date": day.isoformat(), "items": items, "totals": totals}


async def remove_food_log(session: AsyncSession, user: User, log: FoodLog) -> dict:
    day, meal = clock.local(log.logged_at).date(), log.meal_type
    await session.delete(log)
    await session.flush()
    await settle_meal_xp(session, user.id, day, meal, commit=False)
    await session.commit()
    return {"ok": True}


@app.delete("/api/food-logs/by-request/{client_request_id}")
async def delete_food_log_by_request(client_request_id: UUID, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await economy_v2.lock_owner(session,user.id)
    request_id = str(client_request_id)
    await lock_food_request(session, user.id, request_id)
    await remember_food_cancel(session, user.id, request_id)
    log = await session.scalar(select(FoodLog).where(FoodLog.user_id == user.id, FoodLog.client_request_id == request_id))
    if log is not None:
        return await remove_food_log(session,user,log)
    await session.commit()
    return {"ok":True}


@app.delete("/api/food-logs/{log_id}")
async def delete_food_log(log_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await economy_v2.lock_owner(session,user.id)
    log = await session.get(FoodLog, log_id)
    if log is None or log.user_id != user.id:
        raise HTTPException(404, "Запись не найдена")
    if log.client_request_id:
        request_id=log.client_request_id
        await lock_food_request(session,user.id,request_id)
        await remember_food_cancel(session,user.id,request_id)
        log=await session.get(FoodLog,log_id,populate_existing=True)
        if log is None:
            await session.commit()
            return {"ok":True}
    return await remove_food_log(session,user,log)


class FoodLogPatch(BaseModel):
    amount_g: float | None = Field(default=None, gt=0, le=5000)  # not sent = keep the amount (a move to another meal)
    unit: str | None = Field(default=None, max_length=12)  # not sent = typed in grams
    qty: float | None = Field(default=None, gt=0, le=5000)
    meal_type: Literal["breakfast", "lunch", "dinner", "snack"] | None = None


@app.patch("/api/food-logs/{log_id}")
async def change_food_log(log_id: int, body: FoodLogPatch, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Fix the grams of an entry, or move it to another meal of the same day (diary menu)."""
    user = await get_or_create_user(tg, session)
    await economy_v2.lock_owner(session,user.id)
    log = await session.scalar(select(FoodLog).options(selectinload(FoodLog.product)).where(FoodLog.id == log_id))
    if log is None or log.user_id != user.id:
        raise HTTPException(404, "Запись не найдена")
    if body.amount_g is not None:
        validate_counted(food_log_out(log)["product"], body.amount_g, body.unit, body.qty)
        log.amount_g, log.unit, log.qty = body.amount_g, body.unit, body.qty
    elif body.unit is not None or body.qty is not None:
        raise HTTPException(422, "Для изменения единицы укажи также вес")
    was = log.meal_type
    if body.meal_type and body.meal_type != log.meal_type:
        # a snack keeps to its day: the slot is the entry's own local time
        log.meal_type, log.snack_slot = body.meal_type, clock.local(log.logged_at).strftime("%H:%M") if body.meal_type == "snack" else None
    await session.flush()
    day = clock.local(log.logged_at).date()
    for meal in {was, log.meal_type}:  # grams down to nothing, or moved away: XP follows
        await settle_meal_xp(session, user.id, day, meal, commit=False)
    await session.commit()
    await session.refresh(log, ["product"])
    return food_log_out(log)


# ---- Body measurements ----


class MeasurementIn(BaseModel):
    measured_on: date | None = None  # default: today
    weight_kg: float | None = Field(default=None, ge=30, le=300)
    waist_cm: float | None = Field(default=None, ge=30, le=250)
    chest_cm: float | None = Field(default=None, ge=40, le=250)
    hips_cm: float | None = Field(default=None, ge=40, le=250)
    body_fat_pct: float | None = Field(default=None, ge=2, le=70)


MEASURE_FIELDS = ("weight_kg", "waist_cm", "chest_cm", "hips_cm", "body_fat_pct")


def measurement_out(m: BodyMeasurement) -> dict:
    return {"id": m.id, "measured_on": m.measured_on.isoformat(), **{k: getattr(m, k) for k in MEASURE_FIELDS}}


@app.put("/api/measurements")
async def save_measurement(
    body: MeasurementIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)
):
    if all(getattr(body, k) is None for k in MEASURE_FIELDS):
        raise HTTPException(422, "Укажи хотя бы одно значение")
    day = body.measured_on or clock.today()
    if day > clock.today() + timedelta(days=1):  # +1: client may be ahead of the server's timezone
        raise HTTPException(422, "Дата в будущем")
    user = await get_or_create_user(tg, session)
    user = await economy_v2.lock_owner(session,user.id)
    m = await session.scalar(
        select(BodyMeasurement).where(BodyMeasurement.user_id == user.id, BodyMeasurement.measured_on == day)
    ) or BodyMeasurement(user_id=user.id, measured_on=day)
    for k in MEASURE_FIELDS:
        setattr(m, k, getattr(body, k))
    session.add(m)
    # Latest weight drives the daily targets, so keep the questionnaire in sync.
    if body.weight_kg is not None:
        latest = await session.scalar(
            select(func.max(BodyMeasurement.measured_on)).where(
                BodyMeasurement.user_id == user.id, BodyMeasurement.weight_kg.is_not(None)
            )
        )
        profile = await session.get(Profile, user.id)
        if profile and (latest is None or day >= latest) and (profile.weight_goal_started_on is None or day >= profile.weight_goal_started_on):
            profile.weight_kg = body.weight_kg
    await session.commit()
    # XP for today's weigh-in only: filling in past dates is history, not a daily habit (and would farm XP)
    xp = await award_xp(session, user.id, "body_measurement", f"measure:{day}") if day == clock.today() else 0
    return {**measurement_out(m), "xp_awarded": xp}


@app.get("/api/measurements")
async def list_measurements(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Newest first, last 365 entries."""
    user = await get_or_create_user(tg, session)
    rows = await session.scalars(
        select(BodyMeasurement)
        .where(BodyMeasurement.user_id == user.id)
        .order_by(BodyMeasurement.measured_on.desc())
        .limit(365)
    )
    return [measurement_out(m) for m in rows]


@app.delete("/api/measurements/{measurement_id}")
async def delete_measurement(
    measurement_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)
):
    user = await get_or_create_user(tg, session)
    user = await economy_v2.lock_owner(session,user.id)
    m = await session.get(BodyMeasurement, measurement_id)
    if m is None or m.user_id != user.id:
        raise HTTPException(404, "Замер не найден")
    day = m.measured_on
    removed_weight = m.weight_kg
    profile = await session.get(Profile, user.id) if removed_weight is not None else None
    await session.delete(m)
    if profile and profile.weight_goal_start_kg is not None and profile.weight_goal_started_on is not None and day >= profile.weight_goal_started_on and profile.weight_kg == removed_weight:
        await session.flush()
        latest = (await session.execute(select(BodyMeasurement.measured_on, BodyMeasurement.weight_kg).where(
            BodyMeasurement.user_id == user.id, BodyMeasurement.weight_kg.is_not(None),
            BodyMeasurement.measured_on >= profile.weight_goal_started_on
        ).order_by(BodyMeasurement.measured_on.desc()).limit(1))).first()
        if latest is None or latest.measured_on <= day:
            profile.weight_kg = latest.weight_kg if latest else profile.weight_goal_start_kg
    await session.commit()
    if not await session.scalar(select(BodyMeasurement.id).where(BodyMeasurement.user_id == user.id, BodyMeasurement.measured_on == day)):
        await revoke_xp(session, user.id, f"measure:{day}")  # weigh, delete, weigh again doesn't pay twice
    return {"ok": True}


# ---- Workout journal ----


class WorkoutLogIn(BaseModel):
    client_request_id: UUID | None = None
    planned_round: int | None = Field(default=None, ge=1, le=12)
    program_day_id: int | None = None
    title: str = Field(default="Тренировка", min_length=1, max_length=200)
    started_at: datetime | None = None  # started offline: the phone's time, sent later (clock.client_time)


class CompleteIn(BaseModel):
    completed_at: datetime | None = None


class WorkoutSetIn(BaseModel):
    client_request_id: UUID | None = None
    planned_item_id: int | None = Field(default=None, gt=0)
    exercise_id: int
    set_number: int = Field(ge=1, le=50)
    reps: int | None = Field(default=None, gt=0, le=500)
    duration_seconds: int | None = Field(default=None, gt=0, le=86400)
    weight_kg: float = Field(default=0, ge=0, le=500)
    assistance: str | None = Field(default=None, max_length=80)

    @field_validator("assistance")
    @classmethod
    def clean_assistance(cls, value):
        return " ".join(value.split()) or None if value is not None else None


def validate_assistance(body: WorkoutSetIn, exercise: Exercise):
    if body.assistance is not None and exercise.source_id in {WALL,INCLINE}:
        m=re.fullmatch(r"(\d{1,3})\s*(?:см)?",body.assistance,flags=re.I)
        if not m or not 1<=int(m[1])<=300:
            raise HTTPException(422,"Укажи расстояние или высоту опоры в сантиметрах, от 1 до 300")
        body.assistance=f"{int(m[1])} см"
    if body.assistance is not None and (exercise.source_id not in {ASSISTED,WALL,INCLINE} or body.weight_kg != 0 or body.duration_seconds is not None):
        raise HTTPException(422, "Помощь или положение опоры записывается отдельно от веса и времени")


async def own_workout(log_id: int, user: User, session: AsyncSession, *, lock: bool = False) -> WorkoutLog:
    w = (await session.scalar(select(WorkoutLog).where(WorkoutLog.id==log_id, WorkoutLog.user_id==user.id)
          .with_for_update().execution_options(populate_existing=True))) if lock else await session.get(WorkoutLog, log_id)
    if w is None or w.user_id != user.id:
        raise HTTPException(404, "Тренировка не найдена")
    return w


async def workout_bodyweight(session, user_id, day):
    """A same-day diary entry, not current profile weight or historical interpolation."""
    weight = await session.scalar(select(BodyMeasurement.weight_kg).where(
        BodyMeasurement.user_id==user_id, BodyMeasurement.measured_on==day))
    return {"bodyweight_kg":float(weight),"bodyweight_measured_on":day} if valid_mass(weight,30,300) else {}


@app.post("/api/workout-logs")
async def start_workout(body: WorkoutLogIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    request_id = str(body.client_request_id) if body.client_request_id else None
    if body.program_day_id is not None and not request_id:
        await session.scalar(select(User.id).where(User.id==user.id).with_for_update())
    payload = body.model_dump(exclude={"client_request_id", "started_at", "planned_round"})
    fingerprint = hashlib.sha256(json.dumps(body.model_dump(mode="json",exclude={"client_request_id"}),sort_keys=True).encode()).hexdigest() if request_id else None
    if request_id:
        await session.scalar(select(User.id).where(User.id==user.id).with_for_update())
        existing = await session.scalar(select(WorkoutLog).where(WorkoutLog.user_id==user.id, WorkoutLog.client_request_id==request_id))
        if existing:
            if existing.request_fingerprint != fingerprint:
                raise HTTPException(409, "Запрос уже использован для другой тренировки")
            return {"id":existing.id,"title":existing.title}
    planned_round=None; snapshot=None
    if body.program_day_id is not None:
        program = await session.scalar(select(Program).join(ProgramDay, ProgramDay.program_id == Program.id).where(ProgramDay.id == body.program_day_id))
        if program is None or program.owner_user_id not in (None, user.id) or program.archived_at is not None:
            raise HTTPException(404, "День программы не найден")
        if phases_of(program) and program.cycle_weeks:
            clock.use_tz(user.device_tz)
            current,_=await stored_cycle(session,user,program,clock.now())
            next_round=min(program.cycle_weeks,current['completed_by_day'].get(body.program_day_id,0)+1)
            planned_round=body.planned_round or next_round
            if not 1<=planned_round<=next_round:
                raise HTTPException(422,"Этот круг ещё не назначен")
            items=(await session.scalars(select(ProgramExercise).where(ProgramExercise.program_day_id==body.program_day_id).order_by(ProgramExercise.position).options(selectinload(ProgramExercise.exercise)))).all()
            snapshot=apply_phase(model_items(items),phase_for(phases_of(program),planned_round))
    started=clock.client_time(body.started_at)
    body_mass=await workout_bodyweight(session,user.id,clock.local(started).date())
    w = WorkoutLog(user_id=user.id, **payload, client_request_id=request_id, request_fingerprint=fingerprint, planned_round=planned_round,plan_snapshot=snapshot,started_at=started,**body_mass)
    session.add(w)
    await session.commit()
    return {"id": w.id, "title": w.title}


@app.post("/api/workout-logs/{log_id}/sets")
async def log_set(
    log_id: int, body: WorkoutSetIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)
):
    user = await get_or_create_user(tg, session)
    w = await own_workout(log_id, user, session, lock=True)
    exercise = await session.get(Exercise, body.exercise_id)
    if exercise is None or exercise.owner_user_id not in (None, user.id):
        raise HTTPException(404, "Упражнение не найдено")
    if (body.reps is None) == (body.duration_seconds is None):
        raise HTTPException(422, "Укажи повторы или время")
    validate_assistance(body, exercise)
    request_id = str(body.client_request_id) if body.client_request_id else None
    data = body.model_dump(exclude={"client_request_id"})
    if request_id:
        if await session.get(WorkoutSetCancellation,(w.id,request_id)) is not None:
            raise HTTPException(410,"Подход отменён")
        previous = await session.scalar(select(WorkoutSet).where(WorkoutSet.workout_log_id==w.id, WorkoutSet.client_request_id==request_id))
        if previous:
            if any(getattr(previous,key)!=value for key,value in data.items()):
                raise HTTPException(409,"Запрос уже использован для другого подхода")
            return {"id":previous.id,"record":None,"xp_awarded":0}
    if w.completed_at is not None:
        raise HTTPException(409, "Тренировка уже завершена")
    if body.planned_item_id is not None:
        if w.plan_snapshot is not None:
            item=next((i for i in snapshot_items(w.plan_snapshot) if i.id==body.planned_item_id),None)
            belongs=item is not None
        else:
            item=await session.get(ProgramExercise, body.planned_item_id)
            belongs=item is not None and item.program_day_id==w.program_day_id
        if not belongs or body.set_number > item.sets or (item.unit=='seconds') != (body.duration_seconds is not None):
            raise HTTPException(422,"Подход не соответствует назначению")
        existing=await session.scalar(select(WorkoutSet.id).where(WorkoutSet.workout_log_id==w.id, WorkoutSet.planned_item_id==item.id, WorkoutSet.set_number==body.set_number))
        if existing is not None:
            raise HTTPException(409,"Этот плановый подход уже записан")
    record = None if exercise.source_id in {ASSISTED,WALL,INCLINE} else await personal_record(session, user, body, exercise=exercise, workout=w)  # no PR between differing positions
    ws = WorkoutSet(workout_log_id=w.id, **data, client_request_id=request_id)
    session.add(ws)
    await session.commit()
    xp = await award_xp(session, user.id, "personal_record", f"pr:{body.exercise_id}:{clock.today()}") if record else 0
    return {"id": ws.id, "record": record, "xp_awarded": xp}


async def cancel_workout_request(session,log_id,request_id):
    await session.execute(insert(WorkoutSetCancellation).values(workout_log_id=log_id,request_id=request_id).on_conflict_do_nothing())


@app.delete("/api/workout-logs/{log_id}/sets/by-request/{client_request_id}")
async def delete_set_by_request(log_id:int,client_request_id:UUID,tg:dict=Depends(telegram_user),session:AsyncSession=Depends(get_session)):
    user=await get_or_create_user(tg,session)
    w=await own_workout(log_id,user,session,lock=True)
    request_id=str(client_request_id)
    if await session.get(WorkoutSetCancellation,(w.id,request_id)) is not None:
        return {"ok":True}
    if w.completed_at is not None:
        raise HTTPException(409,"Тренировка уже завершена")
    await cancel_workout_request(session,w.id,request_id)
    ws=await session.scalar(select(WorkoutSet).where(WorkoutSet.workout_log_id==w.id,WorkoutSet.client_request_id==request_id))
    exercise_id=ws.exercise_id if ws is not None else None
    if ws is not None: await session.delete(ws)
    await session.commit()
    if exercise_id is not None and not await todays_record(session,user,exercise_id):
        await revoke_xp(session,user.id,f"pr:{exercise_id}:{clock.today()}")
    return {"ok":True}


@app.delete("/api/workout-logs/{log_id}/sets/{set_id}")
async def delete_set(log_id: int, set_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Undo a set saved by mistake, while the workout is still going."""
    user = await get_or_create_user(tg, session)
    w = await own_workout(log_id, user, session, lock=True)
    if w.completed_at is not None:
        raise HTTPException(409, "Тренировка уже завершена")
    ws = await session.get(WorkoutSet, set_id)
    if ws is None or ws.workout_log_id != w.id:
        raise HTTPException(404, "Подход не найден")
    exercise_id = ws.exercise_id
    if ws.client_request_id: await cancel_workout_request(session,w.id,ws.client_request_id)
    await session.delete(ws)
    await session.commit()
    if not await todays_record(session, user, exercise_id):  # a fake heavy set, deleted: its record XP goes too
        await revoke_xp(session, user.id, f"pr:{exercise_id}:{clock.today()}")
    return {"ok": True}


async def todays_record(session: AsyncSession, user: User, exercise_id: int) -> bool:
    """Does a set logged today still beat everything before today (the same measures as personal_record)?"""
    exercise=await session.get(Exercise,exercise_id)
    if exercise and exercise.source_id in {ASSISTED,WALL,INCLINE}:
        return False
    today = clock.local_start(clock.today())
    if exercise and exercise.source_id in STREETLIFT_IDS:
        # Replay actual rows in chronological order with the same metric as the
        # live record event; a second set on the same day can establish a PR.
        history=(await session.execute(select(WorkoutSet.reps,WorkoutSet.duration_seconds,
            WorkoutSet.weight_kg,WorkoutSet.assistance,WorkoutLog.bodyweight_kg,WorkoutLog.started_at)
            .join(WorkoutLog,WorkoutLog.id==WorkoutSet.workout_log_id)
            .where(WorkoutLog.user_id==user.id,WorkoutSet.exercise_id==exercise_id,WorkoutLog.started_at<=clock.now())
            .order_by(WorkoutLog.started_at,WorkoutLog.id,WorkoutSet.id))).all()
        best={}
        for reps,duration,added,assistance,bw,at in history:
            metric=streetlift_metric(dict(reps=reps,duration_seconds=duration,weight_kg=added,assistance=assistance,bodyweight_kg=bw))
            if metric is None:continue
            key,value=metric
            if at>=today and key in best and value>best[key]:return True
            best[key]=max(value,best.get(key,0))
        return False
    rows = list(await session.execute(
        select(WorkoutSet.reps, WorkoutSet.duration_seconds, WorkoutSet.weight_kg, WorkoutLog.started_at >= today)
        .join(WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id)
        .where(WorkoutLog.user_id == user.id, WorkoutSet.exercise_id == exercise_id)))

    def best(fresh: bool) -> tuple[float, float, int]:
        sel = [r for r in rows if bool(r[3]) == fresh]
        return (max((e1rm(w, r) for r, _, w, _ in sel if r and w and r <= 15), default=0),
                max((d or 0 for _, d, _, _ in sel), default=0), max((r or 0 for r, _, w, _ in sel if not w), default=0))
    old, new = best(False), best(True)
    return any(o and n > o * (1.005 if i == 0 else 1) for i, (o, n) in enumerate(zip(old, new)))


def e1rm(weight: float, reps: int) -> float:
    """Estimated one-rep max (Epley): compares 60 kg × 10 with 70 kg × 5."""
    return weight if reps==1 else weight * (1 + reps / 30)


async def personal_record(session: AsyncSession, user: User, body: "WorkoutSetIn", *, exercise, workout) -> dict | None:
    """Is this set better than every earlier set of the exercise? Weighted: by estimated 1RM (reps ≤ 15 only, beyond
    that the formula lies); bodyweight: by reps; timed: by seconds. The very first time is not a record yet."""
    if exercise.source_id in STREETLIFT_IDS:
        # Do not award a current-day PR for an offline replay of an older day.
        # Comparison only with earlier sessions (or earlier sets in this workout).
        if clock.local(workout.started_at).date()!=clock.today():
            return None
        rows=(await session.execute(select(WorkoutSet.reps,WorkoutSet.duration_seconds,WorkoutSet.weight_kg,
            WorkoutSet.assistance,WorkoutLog.bodyweight_kg)
            .join(WorkoutLog,WorkoutLog.id==WorkoutSet.workout_log_id)
            .where(WorkoutLog.user_id==user.id,WorkoutSet.exercise_id==body.exercise_id,
                   or_(WorkoutLog.started_at<workout.started_at,
                       and_(WorkoutLog.started_at==workout.started_at,WorkoutLog.id<=workout.id))))).all()
        history=[dict(reps=r,duration_seconds=d,weight_kg=w,assistance=a,bodyweight_kg=bw) for r,d,w,a,bw in rows]
        return streetlift_record({**body.model_dump(),"bodyweight_kg":workout.bodyweight_kg},history)
    rows = list(await session.execute(
        select(WorkoutSet.reps, WorkoutSet.duration_seconds, WorkoutSet.weight_kg)
        .join(WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id)
        .where(WorkoutLog.user_id == user.id, WorkoutSet.exercise_id == body.exercise_id)))
    if not rows:
        return None
    if body.duration_seconds:
        best = max((d or 0) for _, d, _ in rows)
        return {"kind": "time", "value": body.duration_seconds, "previous": best} if best and body.duration_seconds > best else None
    if body.weight_kg > 0 and body.reps <= 15:
        best = max((e1rm(w, r) for r, _, w in rows if r and w and r <= 15), default=0)
        now = e1rm(body.weight_kg, body.reps)
        return {"kind": "weight", "value": round(now, 1), "previous": round(best, 1)} if best and now > best * 1.005 else None
    if body.weight_kg == 0:
        best = max((r or 0 for r, _, w in rows if not w), default=0)
        return {"kind": "reps", "value": body.reps, "previous": best} if best and body.reps > best else None
    return None


class RestIn(BaseModel):
    seconds: int = Field(ge=10, le=900)
    next: str = Field(default="", max_length=120)  # the exercise to go back to


@app.post("/api/rest-timer")
async def rest_timer(body: RestIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """A Telegram message when the rest is over, for when the app is in the background. The app cancels it if it is
    open when the time comes (hence the few spare seconds); one timer per user."""
    user = await get_or_create_user(tg, session)
    await session.execute(delete(Outbox).where(Outbox.telegram_id == user.telegram_id, Outbox.kind == "rest", Outbox.sent_at.is_(None)))
    text_ = "⏱ Отдых окончен — пора на следующий подход" + (f": {body.next}" if body.next else "")
    session.add(Outbox(telegram_id=user.telegram_id, kind="rest", text=text_,
                       send_after=datetime.now(timezone.utc) + timedelta(seconds=body.seconds + 4)))
    await session.commit()
    return {"ok": True}


@app.delete("/api/rest-timer")
async def cancel_rest_timer(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await session.execute(delete(Outbox).where(Outbox.telegram_id == user.telegram_id, Outbox.kind == "rest", Outbox.sent_at.is_(None)))
    await session.commit()
    return {"ok": True}


@app.post("/api/workout-logs/{log_id}/complete")
async def complete_workout(log_id: int, body: CompleteIn | None = None, tg: dict = Depends(telegram_user),
                           session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await economy_v2.lock_if_managed(session,user.id)
    managed = await economy_v2.managed(session,user.id)
    w = await own_workout(log_id, user, session, lock=True)
    if not await session.scalar(select(WorkoutSet.id).where(WorkoutSet.workout_log_id == w.id).limit(1)):
        raise HTTPException(400, "Добавь хотя бы один подход")  # no XP for empty workouts
    first = w.completed_at is None
    if first:
        w.completed_at = clock.client_time(body and body.completed_at, w.started_at)
        if managed:
            await session.flush()
        else:
            await session.commit()
            from backend.api.groups import on_workout
            await on_workout(session,user,w)
    sets = await session.scalar(select(func.count()).where(WorkoutSet.workout_log_id == w.id))
    await session.refresh(w)
    minutes = (w.completed_at - w.started_at).total_seconds() / 60
    real = sets >= MIN_WORKOUT_SETS and minutes >= MIN_WORKOUT_MINUTES
    if managed:
        xp=await economy_v2.movement(session,user.id,w.completed_at) if real and first else 0
    else: xp = await award_xp(session, user.id, "workout_completed", f"workout:{w.id}") if real else 0
    await sync_evolution(session, user.id, "iron_will")
    await session.commit()
    note = (None if xp or not first else f"XP за тренировку — от {MIN_WORKOUT_SETS} подходов" if sets < MIN_WORKOUT_SETS
            else f"XP за тренировку — от {MIN_WORKOUT_MINUTES} минут" if minutes < MIN_WORKOUT_MINUTES
            else "XP за движение начисляется один раз за день. Тренировка сохранена." if managed
            else "XP дают за одну тренировку в сутки и до 6 в неделю. Эта сохранена без XP")
    profile = await session.get(Profile, user.id)
    tip = profile and body_facts.workout_tip(profile.sex, w.id, profile.weight_kg, profile.height_cm)
    items = snapshot_items(w.plan_snapshot) if w.plan_snapshot is not None else (await session.scalars(select(ProgramExercise).where(ProgramExercise.program_day_id==w.program_day_id))).all() if w.program_day_id is not None else []
    actual = (await session.scalars(select(WorkoutSet).where(WorkoutSet.workout_log_id==w.id))).all()
    return {"ok": True, "xp_awarded": xp, "xp_note": note, "tip": tip, "started_at":w.started_at.isoformat(), "completed_at":w.completed_at.isoformat(), "plan_completion":plan_completion(items,actual)}


class EffortIn(BaseModel):
    effort: str = Field(pattern=r"^(easy|ok|hard)$")


class PastWorkoutIn(BaseModel):
    client_request_id: UUID | None = None
    planned_round: int | None = Field(default=None,ge=1,le=12)
    program_day_id: int | None = None
    title: str = Field(default="Тренировка", min_length=1, max_length=200)
    day: date  # today or yesterday, the user's local date
    start: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    minutes: int = Field(ge=5, le=300)
    sets: list[WorkoutSetIn] = Field(min_length=1, max_length=100)


@app.post("/api/workout-logs/past")
async def past_workout(body: PastWorkoutIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """A workout written in afterwards, whole: today or yesterday, one a day. It counts for progress, the coach and the
    training-day norm; XP is half and it stays out of duels and group ratings (nothing proves it happened)."""
    user = await get_or_create_user(tg, session)
    await session.scalar(select(User.id).where(User.id==user.id).with_for_update())
    request_id = str(body.client_request_id) if body.client_request_id else None
    # The same immutable manual request can be retried after a lost response,
    # even when midnight has passed. The owner lock also serializes live starts.
    fingerprint = hashlib.sha256(json.dumps({"kind":"past", "body":body.model_dump(mode="json",exclude={"client_request_id"})},sort_keys=True).encode()).hexdigest() if request_id else None
    if request_id:
        existing=await session.scalar(select(WorkoutLog).where(WorkoutLog.user_id==user.id, WorkoutLog.client_request_id==request_id))
        if existing:
            if not existing.after or existing.request_fingerprint!=fingerprint:
                raise HTTPException(409,"Запрос уже использован для другой тренировки")
            return {"id":existing.id,"xp_awarded":0,"xp_note":"Эта тренировка уже сохранена.","tip":None,
                    "started_at":existing.started_at.isoformat(),"completed_at":existing.completed_at.isoformat()}
    today = clock.today()
    if body.day not in (today, today - timedelta(days=1)):
        raise HTTPException(422, "Записать можно тренировку за сегодня или вчера")
    h, m = map(int, body.start.split(":"))
    zone=clock.local_start(body.day).tzinfo
    wall=datetime.combine(body.day,datetime.min.time()).replace(hour=h,minute=m)
    local_started=wall.replace(tzinfo=zone)
    started=local_started.astimezone(timezone.utc)
    # A clock change can skip or repeat a local wall time. Without a recorded
    # offset we cannot know which occurrence was meant; never invent it.
    if started.astimezone(zone).replace(tzinfo=None)!=wall or local_started.replace(fold=1).utcoffset()!=local_started.utcoffset():
        raise HTTPException(422,"В это время переводят часы. Укажи однозначное местное время начала.")
    completed = started + timedelta(minutes=body.minutes)
    if completed > clock.now() + timedelta(minutes=5):
        raise HTTPException(422, "Эта тренировка ещё не закончилась — проверь время")
    if await session.scalar(select(WorkoutLog.id).where(WorkoutLog.user_id == user.id, WorkoutLog.after.is_(True),
                                                        WorkoutLog.started_at >= clock.local_start(body.day),
                                                        WorkoutLog.started_at < clock.local_start(body.day + timedelta(days=1)))):
        raise HTTPException(409, "За этот день тренировка уже записана после — следующую отметь в плеере во время занятия")
    planned_round=None; snapshot=None; plan_items=[]
    if body.program_day_id is not None:
        program = await session.scalar(select(Program).join(ProgramDay, ProgramDay.program_id == Program.id).where(ProgramDay.id == body.program_day_id))
        if program is None or program.owner_user_id not in (None, user.id) or program.archived_at is not None:
            raise HTTPException(404, "День программы не найден")
        plan_items=(await session.scalars(select(ProgramExercise).where(ProgramExercise.program_day_id==body.program_day_id).order_by(ProgramExercise.position).options(selectinload(ProgramExercise.exercise)))).all()
        if phases_of(program) and program.cycle_weeks:
            progress,_=await stored_cycle(session,user,program,clock.now())
            next_round=min(program.cycle_weeks,progress['completed_by_day'].get(body.program_day_id,0)+1)
            planned_round=body.planned_round or next_round
            if not 1<=planned_round<=next_round:raise HTTPException(422,"Этот круг ещё не назначен")
            snapshot=apply_phase(model_items(plan_items),phase_for(phases_of(program),planned_round))
            plan_items=snapshot_items(snapshot)
    slots=set(); planned_by_id={i.id:i for i in plan_items}
    for s in body.sets:
        exercise = await session.get(Exercise, s.exercise_id)
        if exercise is None or exercise.owner_user_id not in (None, user.id):
            raise HTTPException(404, "Упражнение не найдено")
        if (s.reps is None) == (s.duration_seconds is None):
            raise HTTPException(422, "Укажи повторы или время")
        validate_assistance(s, exercise)
        if s.planned_item_id is not None:
            item=planned_by_id.get(s.planned_item_id);slot=(s.planned_item_id,s.set_number)
            if item is None or s.set_number>item.sets or (item.unit=='seconds')!=(s.duration_seconds is not None) or slot in slots:
                raise HTTPException(422,"Подход не соответствует назначению")
            slots.add(slot)
    body_mass=await workout_bodyweight(session,user.id,body.day)
    w = WorkoutLog(user_id=user.id, program_day_id=body.program_day_id, title=body.title, started_at=started, completed_at=completed, after=True,planned_round=planned_round,plan_snapshot=snapshot,client_request_id=request_id,request_fingerprint=fingerprint,**body_mass)
    w.sets = [WorkoutSet(**s.model_dump(exclude={"client_request_id"})) for s in body.sets]
    session.add(w)
    await session.flush()
    real = len(body.sets) >= MIN_WORKOUT_SETS and body.minutes >= MIN_WORKOUT_MINUTES
    managed=await economy_v2.managed(session,user.id)
    if managed:
        xp=await economy_v2.movement(session,user.id,w.completed_at) if real else 0
    else: xp = await award_xp(session, user.id, "workout_logged", f"workout:{w.id}") if real else 0
    await sync_evolution(session, user.id, "iron_will")
    await session.commit()
    note = None if xp else (f"XP — от {MIN_WORKOUT_SETS} подходов и {MIN_WORKOUT_MINUTES} минут" if not real
                            else "XP за движение начисляется один раз за день. Тренировка сохранена." if managed
                            else "XP за запись после — одна тренировка в сутки. Эта сохранена без XP")
    profile = await session.get(Profile, user.id)
    tip = profile and body_facts.workout_tip(profile.sex, w.id, profile.weight_kg, profile.height_cm)
    return {"id": w.id, "xp_awarded": xp, "xp_note": note, "tip": tip, "started_at":w.started_at.isoformat(), "completed_at":w.completed_at.isoformat()}


@app.post("/api/workout-logs/{log_id}/effort")
async def workout_effort(log_id: int, body: EffortIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """How the workout felt: next time an easy one goes heavier sooner, a hard one keeps the weight."""
    user = await get_or_create_user(tg, session)
    w = await own_workout(log_id, user, session)
    w.effort = body.effort
    await session.commit()
    return {"ok": True}


@app.post("/api/workout-logs/{log_id}/sets/{set_id}/effort")
async def set_effort(log_id: int, set_id: int, body: EffortIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """How one set felt, tapped during the rest: the exercise's next weight follows its hardest set."""
    user = await get_or_create_user(tg, session)
    w = await own_workout(log_id, user, session)
    ws = await session.get(WorkoutSet, set_id)
    if ws is None or ws.workout_log_id != w.id:
        raise HTTPException(404, "Подход не найден")
    ws.effort = body.effort
    await session.commit()
    return {"ok": True}


@app.get("/api/workout-logs")
async def list_workout_logs(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    rows = await session.scalars(
        select(WorkoutLog)
        .options(selectinload(WorkoutLog.sets))
        .where(WorkoutLog.user_id == user.id)
        .order_by(WorkoutLog.started_at.desc())
        .limit(50)
    )
    return [
        {
            "id": w.id, "title": w.title, "program_day_id": w.program_day_id,
            "started_at": w.started_at.isoformat(),
            "completed_at": w.completed_at.isoformat() if w.completed_at else None,
            "sets": len(w.sets), "after": w.after,
        }
        for w in rows
    ]


@app.get("/api/workout-logs/{log_id}")
async def workout_log_detail(log_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    workout = await own_workout(log_id, user, session)
    rows = (await session.execute(
        select(WorkoutSet, Exercise.name).join(Exercise, Exercise.id == WorkoutSet.exercise_id)
        .where(WorkoutSet.workout_log_id == workout.id).order_by(WorkoutSet.id)
    )).all()
    return {"bodyweight_kg":workout.bodyweight_kg,
            "bodyweight_measured_on":workout.bodyweight_measured_on.isoformat() if workout.bodyweight_measured_on else None,
            "sets": [{"id": item.id, "name": name, "set_number": item.set_number,
                      "reps": item.reps, "duration_seconds": item.duration_seconds,
                      "weight_kg": item.weight_kg, "assistance": item.assistance, "effort":item.effort,
                      "planned_item_id":item.planned_item_id} for item, name in rows]}


@app.get("/api/exercises/last")
async def last_sets(
    ids: str = Query(..., max_length=500), exclude_log_id: int | None = Query(None, ge=1),
    tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)
):
    """For each exercise id: the sets from the latest workout where the user did it ("в прошлый раз 60 кг × 8"), how
    that workout felt, and the best set of each of the last 4 workouts (a plateau: the weight stopped growing)."""
    user = await get_or_create_user(tg, session)
    wanted = {int(x) for x in ids.split(",") if x.strip().isdigit()}
    rows = await session.execute(
        select(WorkoutSet, WorkoutLog.id, WorkoutLog.started_at, WorkoutLog.effort)
        .join(WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id)
        .where(WorkoutLog.user_id == user.id, WorkoutSet.exercise_id.in_(wanted),
               *([WorkoutLog.id != exclude_log_id] if exclude_log_id is not None else []))
        .order_by(WorkoutLog.started_at.desc(), WorkoutSet.set_number)
    )
    out: dict[int, dict] = {}
    for ws, log_id, at, effort in rows:
        last = out.setdefault(ws.exercise_id, {"log_id": log_id, "date": at.astimezone(clock.tz()).date().isoformat(), "sets": [],
                                               "effort": effort, "set_efforts": [], "history": {}})
        if last["log_id"] == log_id:
            last["sets"].append({"reps": ws.reps, "duration_seconds": ws.duration_seconds, "weight_kg": ws.weight_kg, **({"assistance": ws.assistance} if ws.assistance else {})})
            if ws.effort:
                last["set_efforts"].append(ws.effort)
        best = last["history"].get(log_id)
        if (log_id in last["history"] or len(last["history"]) < 4) and (
                best is None or ((ws.weight_kg or 0), (ws.reps or 0)) > (best["weight_kg"], best["reps"])):
            last["history"][log_id] = {"weight_kg": ws.weight_kg or 0, "reps": ws.reps or 0}
    return {str(k): {"date": v["date"], "sets": v["sets"], "effort": exercise_effort(v["set_efforts"]) or v["effort"],
                     "history": list(v["history"].values())} for k, v in out.items()}


def exercise_effort(efforts: list[str]) -> str | None:
    """The sets' marks for one exercise: any hard one makes it hard, all easy — easy; none marked: the workout's own mark."""
    return None if not efforts else "hard" if "hard" in efforts else "easy" if all(e == "easy" for e in efforts) else "ok"


@app.post("/api/bootstrap")
async def bootstrap(meal_type: str | None = None, tg: dict = Depends(authenticated_telegram_user), session: AsyncSession = Depends(get_session)):
    """Everything the first screen needs in one round trip (through the tunnel each request costs ~0.2-0.5 s)."""
    from backend.api.ai import status as ai_status
    from backend.api.daily import get_water, week
    from backend.api.fasting import get_fasting
    from backend.api.kitchen import MEALS, usual_for
    from backend.api.quests import quests
    from backend.api.stats import achievements

    user = await get_or_create_user(tg, session)
    if legal.ready() and not legal.agreed(user):
        # Keep the first-screen response shape so older clients can show Consent, but
        # never call diary/quests/achievements while the current consent is missing.
        me = await auth(tg, session)
        return {
            "auth": me,
            "food_day": {"date": clock.today().isoformat(), "items": [],
                         "totals": {"kcal": 0, "protein_g": 0, "fat_g": 0, "carbs_g": 0}},
            "water": {"ml": 0, "goal_ml": 0}, "week": {"streak": 0, "days": []},
            "workout_logs": [], "measurements": [], "achievements": {"items": [], "new": [], "freezes": 0},
            "ai": {"enabled": False}, "programs": [], "quests": None, "habits": [], "habit_reward_xp": 0,
            "usual": None, "invites": {"teams": 0, "challenges": 0, "duels": 0},
        }
    week_tasks = await quests(tg, session) if await session.get(Profile, user.id) else None
    me = await auth(tg, session)  # after the tasks: their XP is already in the level shown
    habit_snapshot = await habit_list(session, await get_or_create_user(tg, session), with_xp=True)
    return {
        "auth": me,
        "food_day": await get_food_logs(None, tg, session),
        "water": await get_water(tg, session),
        "week": await week(tg, session),
        "workout_logs": await list_workout_logs(tg, session),
        "measurements": await list_measurements(tg, session),
        "achievements": await achievements(tg, session),
        "ai": await ai_status(tg, session),
        "programs": await list_programs(tg, session),
        "quests": week_tasks,
        "yesterday": await yesterday_meals(tg, session),
        "habits": habit_snapshot["habits"], "habit_reward_xp": habit_snapshot["reward_xp"],
        # what Home asked for in two more requests right after this one
        "fasting": await get_fasting(tg, session),
        "usual": await usual_for(session, await get_or_create_user(tg, session), meal_type) if meal_type in MEALS else None,
        "invites": await invites(session, await get_or_create_user(tg, session)),
    }


async def invites(session: AsyncSession, user: User) -> dict:
    """Friends' calls not answered yet — a team, a challenge, a duel: Home shows them, the answer is in Прогресс → Друзья."""
    from backend.database.models import ChallengeMember, Duel, TeamMember

    count = lambda q: session.scalar(select(func.count()).select_from(q.subquery()))
    return {"teams": await count(select(TeamMember.team_id).where(TeamMember.user_id == user.id, TeamMember.joined.is_(False))),
            "challenges": await count(select(ChallengeMember.challenge_id).where(ChallengeMember.user_id == user.id, ChallengeMember.joined.is_(False))),
            "duels": await count(select(Duel.id).where(Duel.opponent_id == user.id, Duel.status == "pending"))}


async def yesterday_meals(tg: dict, session: AsyncSession) -> dict:
    """{date, meals: {meal_type: {kcal, items}}} for yesterday: Home offers "повторить вчерашний завтрак"."""
    d = clock.today() - timedelta(days=1)
    day = await get_food_logs(d, tg, session)
    meals: dict[str, dict] = {}
    for i in day["items"]:
        m = meals.setdefault(i["meal_type"], {"kcal": 0, "items": 0})
        m["kcal"] += i["kcal"]
        m["items"] += 1
    return {"date": d.isoformat(), "meals": meals}


app.include_router(ai_router)
app.include_router(speech_router)
app.include_router(faq_router)
app.include_router(intake_router)
app.include_router(feedback_router)
app.include_router(daily_router)
app.include_router(sleep_diary_router)
app.include_router(health_diary_router)
app.include_router(wrap_router)
app.include_router(monthly_router)
app.include_router(fasting_router)
app.include_router(shopping_router)
app.include_router(coach_router)
app.include_router(quick_food_router)
app.include_router(stats_router)
app.include_router(social_router)
app.include_router(quests_router)
app.include_router(shop_router)
app.include_router(habits_router)
app.include_router(kitchen_router)
app.include_router(energy_router)
app.include_router(leagues_router)
app.include_router(challenges_router)
app.include_router(report_router)
app.include_router(library_router)
app.include_router(legal.router)
app.include_router(workout_import_router)
app.include_router(teams_router)
app.include_router(account_router)
app.include_router(meal_preferences_router)
app.include_router(saved_meal_plan_router)
app.include_router(subscription_router)
from backend.api.economy import router as economy_router
app.include_router(economy_router)
from backend.api.academy import router as academy_router
app.include_router(academy_router)


# Serve the built Mini App from the same origin, so one HTTPS tunnel covers UI + API.
_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"


class WebApp(StaticFiles):
    """Hashed build files never change: the phone keeps them for a year. index.html is always re-checked,
    so a new build is picked up on the next open."""

    async def get_response(self, path, scope):
        r = await super().get_response(path, scope)
        r.headers["Cache-Control"] = "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"
        return r


if _dist.is_dir():
    app.mount("/", WebApp(directory=_dist, html=True), name="webapp")
