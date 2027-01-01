from datetime import date, datetime

from sqlalchemy import ARRAY, BigInteger, Boolean, CheckConstraint, Date, DateTime, FetchedValue, Float, ForeignKey, Index, Integer, JSON, SmallInteger, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.core.sealed import SealedJSON, SealedList, SealedText
from backend.database.db import Base


class User(Base):
    __tablename__ = "users"
    showcase: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}")
    selected_title: Mapped[str | None] = mapped_column(String(32))
    pinned_badge: Mapped[str | None] = mapped_column(String(32))

    id: Mapped[int] = mapped_column(primary_key=True)
    telegram_id: Mapped[int] = mapped_column(BigInteger, unique=True, index=True)
    username: Mapped[str | None] = mapped_column(String(64))
    first_name: Mapped[str | None] = mapped_column(String(128))
    language_code: Mapped[str | None] = mapped_column(String(8))
    xp: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    level: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    xp_spent: Mapped[int] = mapped_column(Integer, default=0, server_default="0")  # in the shop; xp itself never goes down for it
    name_style: Mapped[str | None] = mapped_column(String(16))  # worn now: gamification.STYLES
    # app preferences kept on the account: the Mini App's address (and so its browser storage) changes with the tunnel
    theme: Mapped[str | None] = mapped_column(String(8))
    accent: Mapped[str | None] = mapped_column(String(7))
    program_id: Mapped[int | None] = mapped_column(ForeignKey("programs.id", ondelete="SET NULL"))
    # earned every 7 days of streak (max 2); a missed day spends one instead of breaking the streak
    streak_freezes: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # IANA zone of the phone, sent by the Mini App on every request: the user's "today" follows it (also when travelling)
    device_tz: Mapped[str | None] = mapped_column(String(64))
    invite_code: Mapped[str | None] = mapped_column(String(16), unique=True)  # t.me/<bot>?start=f<code> makes friends
    invited_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))  # gets XP once we fill the profile
    pro_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # server-owned entitlement, set only by verified billing
    boost_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # x2 XP until then (duel win)
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # agreed to the data processing (152-ФЗ)
    league_tier: Mapped[int] = mapped_column(Integer, default=0, server_default="0")  # 0 Бронза … 4 Алмаз
    consent_version: Mapped[str | None] = mapped_column(String(20))  # which texts (api/legal.py VERSION)
    ai_consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # separately: sending food photos and diary numbers to a foreign AI
    health_consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # separately: allergies, injuries
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StarOrder(Base):
    """Server-owned Stars receipt ledger, dormant until a payment adapter is reviewed.

    The random payload is the invoice ID; no account or health data in it.
    On account deletion retain only the detached receipt for reconciliation;
    the operator must approve financial-record retention before selling anything.
    """
    __tablename__ = "star_orders"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_star_amount"),
        CheckConstraint("(sku = 'pro_30' AND days = 30) OR (sku = 'pro_365' AND days = 365)", name="ck_star_offer"),
        CheckConstraint("charge_id IS NULL OR (precheckout_id IS NOT NULL AND granted_at IS NOT NULL AND grant_until IS NOT NULL)", name="ck_star_captured"),
        CheckConstraint("refunded_at IS NULL OR charge_id IS NOT NULL", name="ck_star_refunded"),
        CheckConstraint("canceled_at IS NULL OR precheckout_id IS NULL", name="ck_star_canceled"),
    )

    payload: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    sku: Mapped[str] = mapped_column(String(16))
    amount: Mapped[int] = mapped_column(Integer)
    days: Mapped[int] = mapped_column(Integer)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    precheckout_id: Mapped[str | None] = mapped_column(String(256), unique=True)
    charge_id: Mapped[str | None] = mapped_column(String(256), unique=True)
    granted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    grant_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    previous_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    refunded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    canceled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reconcile_required: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class StarTestEvent(Base):
    """Durable normalized receipts from the dedicated Telegram TEST network only."""
    __tablename__ = "star_test_events"
    update_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    kind: Mapped[str] = mapped_column(String(12))
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    payload: Mapped[str] = mapped_column(String(64))
    currency: Mapped[str] = mapped_column(String(8))
    amount: Mapped[int] = mapped_column(Integer)
    charge_id: Mapped[str] = mapped_column(String(256))
    is_recurring: Mapped[bool] = mapped_column(Boolean, default=False)
    subscription_expiration_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ConsentEvent(Base):
    """Every consent given or taken back, with the version of its text. Goes with the account."""
    __tablename__ = "consent_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(16))  # terms | main | health | ai | supplements
    granted: Mapped[bool] = mapped_column(Boolean)
    version: Mapped[str] = mapped_column(String(32))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Profile(Base):
    """Questionnaire answers. Separate table so existing databases pick it up via create_all."""

    __tablename__ = "profiles"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    sex: Mapped[str] = mapped_column(String(8))
    birth_year: Mapped[int] = mapped_column(Integer)
    height_cm: Mapped[int] = mapped_column(Integer)
    weight_kg: Mapped[float] = mapped_column(Float)
    activity: Mapped[str] = mapped_column(String(16))
    goal: Mapped[str] = mapped_column(String(16))
    training_intake: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    # Extended questionnaire (Logos engine). Nullable: profiles saved before it stay valid.
    experience: Mapped[str | None] = mapped_column(String(16))
    equipment: Mapped[list[str] | None] = mapped_column(ARRAY(String))
    sessions_per_week: Mapped[int | None] = mapped_column(Integer)
    session_minutes: Mapped[int | None] = mapped_column(Integer)
    allergies: Mapped[list[str] | None] = mapped_column(SealedList)
    meals_per_day: Mapped[int | None] = mapped_column(Integer)
    sleep_hours: Mapped[float | None] = mapped_column(Float)
    stress: Mapped[str | None] = mapped_column(String(16))
    injury: Mapped[str | None] = mapped_column(SealedText)  # None = no injuries; knees | back | shoulders | other
    target_weight_kg: Mapped[float | None] = mapped_column(Float)
    weight_goal_start_kg: Mapped[float | None] = mapped_column(Float)
    weight_goal_started_on: Mapped[date | None] = mapped_column(Date)
    # body and fitness check from the questionnaire: for picking the program (levels 1..8 / 1..5 match the pictures)
    body_now: Mapped[int | None] = mapped_column(Integer)
    body_target: Mapped[int | None] = mapped_column(Integer)
    squats: Mapped[str | None] = mapped_column(String(8))  # lt15 | 15_30 | gt30 | unknown
    pushups: Mapped[str | None] = mapped_column(String(8))  # lt10 | 10_20 | gt20 | unknown
    pullups: Mapped[str | None] = mapped_column(String(8))  # none | 1_5 | 6_10 | gt10 | unknown
    place: Mapped[str | None] = mapped_column(String(8))  # home | gym (big) | gym_s (small) | outdoor
    focus: Mapped[list[str] | None] = mapped_column(ARRAY(String))  # arms, chest, belly, glutes, legs, back
    training_days: Mapped[list[int] | None] = mapped_column(ARRAY(Integer))  # weekdays 0 = Mon .. 6 = Sun
    target_date: Mapped[date | None] = mapped_column(Date)  # "к какой дате": optional
    kcal_override: Mapped[int | None] = mapped_column(Integer)  # accepted from the real-expenditure estimate; None = formula
    # weekly recalculation of the norm from the diary and the weight (energy.recalc); off when they return to the formula
    kcal_auto: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    kcal_auto_at: Mapped[date | None] = mapped_column(Date)  # the last recalculation
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class MealPreferences(Base):
    __tablename__ = "meal_preferences"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    days: Mapped[int] = mapped_column(Integer)
    goal: Mapped[str] = mapped_column(String(16))
    allergies: Mapped[str] = mapped_column(SealedText, default="")
    liked: Mapped[str] = mapped_column(Text, default="")
    disliked: Mapped[str] = mapped_column(Text, default="")
    budget: Mapped[int | None] = mapped_column(Integer)
    current_spend: Mapped[int | None] = mapped_column(Integer)
    persons: Mapped[int] = mapped_column(Integer, server_default="1")
    children: Mapped[int] = mapped_column(Integer, server_default="0")  # of the persons
    shop: Mapped[str] = mapped_column(String(16), server_default="magnit")  # whose prices cost the plan
    selected_meals: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{breakfast,lunch,dinner}")
    shared_meals: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}")
    dietary_type: Mapped[str] = mapped_column(String(16), server_default="omnivore")
    cooking_mode: Mapped[str] = mapped_column(String(16), server_default="daily")
    batch_days: Mapped[int] = mapped_column(Integer, server_default="2")
    liked_recipe_ids: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}")
    disliked_recipe_ids: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}")
    sex: Mapped[str | None] = mapped_column(String(8))
    quick: Mapped[bool] = mapped_column(Boolean, server_default="false")  # dishes up to 30 minutes
    snack_policy: Mapped[str] = mapped_column(String(16), server_default="auto")
    protein_snacks: Mapped[bool] = mapped_column(Boolean, server_default="false")  # a protein snack every day
    kitchen: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{oven,blender,microwave}")  # what's there to cook with


class SavedMealPlan(Base):
    __tablename__ = "saved_meal_plans"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    payload: Mapped[dict] = mapped_column(SealedJSON, nullable=False)  # holds the allergies it was made for


class XpEvent(Base):
    """Ledger of granted XP. Unique (user_id, event_key) blocks double awards."""

    __tablename__ = "xp_events"
    __table_args__ = (UniqueConstraint("user_id", "event_key"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    event_type: Mapped[str] = mapped_column(String(64))
    event_key: Mapped[str] = mapped_column(String(128))
    xp: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ---- Reference data (imported from content/ by backend/seed/import_data.py) ----


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200), index=True)
    brand: Mapped[str | None] = mapped_column(String(100))
    barcode: Mapped[str | None] = mapped_column(String(32), unique=True)
    # nutrition per 100 g
    kcal: Mapped[float] = mapped_column(Float)
    protein_g: Mapped[float] = mapped_column(Float, default=0)
    fat_g: Mapped[float] = mapped_column(Float, default=0)
    carbs_g: Mapped[float] = mapped_column(Float, default=0)
    category: Mapped[str | None] = mapped_column(String(100))
    # a typical serving, e.g. 350 g "порция" of a restaurant dish: lets the user log "1 порция" instead of grams
    portion_g: Mapped[float | None] = mapped_column(Float)
    portion_name: Mapped[str | None] = mapped_column(String(40))
    # Other ways to count it, all in grams: one piece ("шт", "ломтик", "зубчик"), 1 ml (set = a liquid), 1 tablespoon
    piece_g: Mapped[float | None] = mapped_column(Float)
    piece_name: Mapped[str | None] = mapped_column(String(20))
    ml_g: Mapped[float | None] = mapped_column(Float)
    tbsp_g: Mapped[float | None] = mapped_column(Float)
    # NULL = shared catalog; otherwise a custom product (e.g. recognised by AI) visible only to its owner.
    owner_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # a barcode product one user added (shown to all at once, marked) until others confirm or correct it
    unverified: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    added_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    # times logged by anyone, refreshed hourly (backend.core.popularity): search ranks by it without counting the diary
    eaten_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Lower-cased in Python: Postgres with the C locale can't case-fold Cyrillic in ILIKE/lower().
    search_text: Mapped[str] = mapped_column(
        Text, default=lambda ctx: _search_text(ctx.get_current_parameters()), index=True
    )
    # name+brand is unique in the shared catalog only: several users may each keep their own "Пепперони" from "Додо"
    __table_args__ = (
        Index("uq_products_shared_name_brand", "name", "brand", unique=True, postgresql_where=owner_user_id.is_(None)),
    )


def _search_text(row: dict) -> str:
    return f"{row['name']} {row.get('brand') or ''}".lower().replace("ё", "е")


class Exercise(Base):
    __tablename__ = "exercises"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    owner_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    muscle_groups: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    equipment: Mapped[list[str]] = mapped_column(ARRAY(String), default=list)
    difficulty: Mapped[str] = mapped_column(String(20), default="beginner")
    description: Mapped[str | None] = mapped_column(Text)
    is_bodyweight: Mapped[bool] = mapped_column(Boolean, default=False)
    # library (free-exercise-db): its id, muscle keys for the map, its two photos (start / end), kind of exercise
    source_id: Mapped[str | None] = mapped_column(String(80), index=True)
    primary_muscles: Mapped[list[str] | None] = mapped_column(ARRAY(String))
    secondary_muscles: Mapped[list[str] | None] = mapped_column(ARRAY(String))
    images: Mapped[list[str] | None] = mapped_column(ARRAY(String))
    category: Mapped[str | None] = mapped_column(String(24))  # strength | stretching | plyometrics | cardio ...
    mechanic: Mapped[str | None] = mapped_column(String(16))  # compound | isolation


class Program(Base):
    __tablename__ = "programs"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    owner_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    goal: Mapped[str] = mapped_column(String(50))
    level: Mapped[str] = mapped_column(String(20))
    days_per_week: Mapped[int] = mapped_column(Integer)
    cycle_weeks: Mapped[int | None] = mapped_column(Integer)
    training_schedule: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    training_assignment_state: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))  # calendar-only deferrals; never workout records
    strength_target: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    training_context: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))  # immutable generation provenance for personal adaptive plans
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # reversible removal of an owned manual plan; keep days and logs
    description: Mapped[str | None] = mapped_column(Text)
    days: Mapped[list["ProgramDay"]] = relationship(cascade="all, delete-orphan", order_by="ProgramDay.day_order")


class ProgramDay(Base):
    __tablename__ = "program_days"

    id: Mapped[int] = mapped_column(primary_key=True)
    program_id: Mapped[int] = mapped_column(ForeignKey("programs.id", ondelete="CASCADE"), index=True)
    day_name: Mapped[str] = mapped_column(String(100))
    day_order: Mapped[int] = mapped_column(Integer)
    items: Mapped[list["ProgramExercise"]] = relationship(
        cascade="all, delete-orphan", order_by="ProgramExercise.position"
    )


class ProgramExercise(Base):
    __tablename__ = "program_exercises"

    id: Mapped[int] = mapped_column(primary_key=True)
    program_day_id: Mapped[int] = mapped_column(ForeignKey("program_days.id", ondelete="CASCADE"), index=True)
    exercise_id: Mapped[int] = mapped_column(ForeignKey("exercises.id"))
    sets: Mapped[int] = mapped_column(Integer)
    reps: Mapped[str] = mapped_column(String(30))  # "8-10", "Max", "45-60 сек"
    unit: Mapped[str] = mapped_column(String(10), default="reps", server_default="reps")
    superset: Mapped[int | None] = mapped_column(Integer)
    rest_seconds: Mapped[int] = mapped_column(Integer)
    planned_weights: Mapped[list[float | None] | None] = mapped_column(ARRAY(Float), nullable=True)
    load_step_kg: Mapped[float | None] = mapped_column(Float)
    notes: Mapped[str | None] = mapped_column(Text)
    position: Mapped[int] = mapped_column(Integer)
    exercise: Mapped[Exercise] = relationship()


# ---- User journals ----


class FoodLog(Base):
    __tablename__ = "food_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    amount_g: Mapped[float] = mapped_column(Float)
    # Frozen per-100 g values and presentation fields at logging time.
    nutrition_snapshot: Mapped[dict | None] = mapped_column(JSON(none_as_null=True), server_default=FetchedValue())
    client_request_id: Mapped[str | None] = mapped_column(String(36))
    unit: Mapped[str | None] = mapped_column(String(12))  # how it was entered, for display: 2 "шт" = amount_g grams
    qty: Mapped[float | None] = mapped_column(Float)
    meal_type: Mapped[str] = mapped_column(String(20))  # breakfast | lunch | dinner | snack
    # snacks can happen several times a day: each one is a separate group, labelled by its start time ("11:30")
    snack_slot: Mapped[str | None] = mapped_column(String(5))
    logged_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    product: Mapped[Product] = relationship()


class FoodRequestCancellation(Base):
    __tablename__ = "food_request_cancellations"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    request_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    cancelled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class FoodBulkRequest(Base):
    """Immutable receipt: one user/UUID across the bulk diary endpoints, retained until account deletion."""
    __tablename__ = "food_bulk_requests"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    request_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    fingerprint: Mapped[str] = mapped_column(String(64))
    receipt: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class FavoriteProduct(Base):
    __tablename__ = "favorite_products"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    product: Mapped[Product] = relationship()


class UserBarcode(Base):
    """A barcode the user linked to their own product (not in the shared catalog or Open Food Facts)."""
    __tablename__ = "user_barcodes"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    barcode: Mapped[str] = mapped_column(String(32), primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"))


class ProductCheck(Base):
    """"Всё верно": a user compared an unverified product with its package."""
    __tablename__ = "product_checks"

    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)


class BarcodeMiss(Base):
    """A scanned barcode found nowhere: asked again in Open Food Facts weekly; the most wanted go to the owner."""
    __tablename__ = "barcode_misses"

    barcode: Mapped[str] = mapped_column(String(32), primary_key=True)
    scans: Mapped[int] = mapped_column(Integer, default=1)
    first_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ReminderSettings(Base):
    """What the bot may remind the user about, and when ("HH:MM" in the user's timezone). The lists of undone things come at lunch_at and
    dinner_at (backend/bot/todo.py); breakfast_at only says when breakfast counts as missed, workout_at is no longer used."""
    __tablename__ = "reminder_settings"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    meals: Mapped[bool] = mapped_column(Boolean, default=True)
    water: Mapped[bool] = mapped_column(Boolean, default=True)
    streak: Mapped[bool] = mapped_column(Boolean, default=True)
    breakfast_at: Mapped[str] = mapped_column(String(5), default="10:00")
    lunch_at: Mapped[str] = mapped_column(String(5), default="14:00")
    dinner_at: Mapped[str] = mapped_column(String(5), default="20:00")
    streak_at: Mapped[str] = mapped_column(String(5), default="21:00")
    weekly: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")  # Sunday summary
    weekly_at: Mapped[str] = mapped_column(String(5), default="19:00", server_default="19:00")
    workout: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")  # morning of a training day
    workout_at: Mapped[str] = mapped_column(String(5), default="17:30", server_default="17:30")  # after work: mornings already have the menu and the sleep question
    habits: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")  # habits and supplements in the day's lists (their own times are set on each)
    tidy: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")  # the bot removes its short-lived messages (backend/bot/tidy.py)
    checkin: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")  # "Как спалось?" in the morning
    checkin_at: Mapped[str] = mapped_column(String(5), default="09:00", server_default="09:00")


class DailyCheckin(Base):
    """A morning check-in: sleep and energy, for "в дни с 7+ часами сна ты…" insights."""
    __tablename__ = "daily_checkins"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    sleep: Mapped[int | None] = mapped_column(SmallInteger)  # 1: <6 h, 2: 6–7, 3: 7–8, 4: 8+
    energy: Mapped[int | None] = mapped_column(SmallInteger)  # 1 low, 2 ok, 3 high
    quality: Mapped[int | None] = mapped_column(SmallInteger)  # sleep quality: 1 poor, 2 so-so, 3 good
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # first completed entry, never extended by edits


class FastingPlan(Base):
    """Intermittent fasting: a daily eating window of 24 - hours, opening at eat_from (user's local time)."""
    __tablename__ = "fasting_plans"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    hours: Mapped[int] = mapped_column(SmallInteger)  # 12 | 14 | 16 | 18
    eat_from: Mapped[str] = mapped_column(String(5))
    remind: Mapped[bool] = mapped_column(Boolean, default=True)


class FrozenDay(Base):
    """A missed day covered by a streak freeze."""
    __tablename__ = "frozen_days"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)


class Purchase(Base):
    """What a user bought for XP: a name style (for good) or a streak freeze."""
    __tablename__ = "purchases"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(32))
    price: Mapped[int] = mapped_column(Integer)
    bought_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class UserAchievement(Base):
    __tablename__ = "user_achievements"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    unlocked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    seen: Mapped[bool] = mapped_column(Boolean, default=False)  # the unlock celebration was shown


class DayCard(Base):
    """The pinned «today» message in a user's bot chat, edited as the day goes (backend/bot/daycard.py)."""
    __tablename__ = "day_card"

    chat_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    message_id: Mapped[int] = mapped_column(BigInteger)
    text_hash: Mapped[str] = mapped_column(String(64), default="")


class ChatKeyboard(Base):
    """The message holding a chat's quick-action buttons (backend/bot/keyboard.py)."""
    __tablename__ = "chat_keyboard"

    chat_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    message_id: Mapped[int] = mapped_column(BigInteger)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ChatCleanup(Base):
    """A bot-chat message to delete later (Telegram allows it for 48 hours only); swept by backend/bot/tidy.py."""
    __tablename__ = "chat_cleanup"

    chat_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    message_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    delete_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class ReminderSent(Base):
    """One row per sent reminder, so a restart or a slow loop never sends the same one twice."""
    __tablename__ = "reminders_sent"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    key: Mapped[str] = mapped_column(String(40), primary_key=True)  # "2026-11-01:lunch"
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class WorkoutLog(Base):
    __tablename__ = "workout_logs"
    __table_args__ = (UniqueConstraint("user_id", "client_request_id", name="uq_workout_logs_client_request"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    program_day_id: Mapped[int | None] = mapped_column(ForeignKey("program_days.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(200))
    client_request_id: Mapped[str | None] = mapped_column(String(36))
    request_fingerprint: Mapped[str | None] = mapped_column(String(64))
    planned_round: Mapped[int | None] = mapped_column(Integer)
    plan_snapshot: Mapped[list[dict] | None] = mapped_column(JSON(none_as_null=True))
    # Immutable, explicitly logged same-day body measurement. Unknown for old/imported logs.
    bodyweight_kg: Mapped[float | None] = mapped_column(Float)
    bodyweight_measured_on: Mapped[date | None] = mapped_column(Date)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    effort: Mapped[str | None] = mapped_column(String(5))  # how it felt: easy / ok / hard
    # written in afterwards (no phone in the gym): counts for progress and the coach, half XP, not in duels or group ratings
    after: Mapped[bool] = mapped_column(default=False, server_default="false")
    sets: Mapped[list["WorkoutSet"]] = relationship(cascade="all, delete-orphan", order_by="WorkoutSet.id")


class WorkoutSetCancellation(Base):
    """A deleted/withdrawn request must not reappear on a delayed offline retry."""
    __tablename__ = "workout_set_cancellations"
    workout_log_id: Mapped[int] = mapped_column(ForeignKey("workout_logs.id",ondelete="CASCADE"),primary_key=True)
    request_id: Mapped[str] = mapped_column(String(36),primary_key=True)


class WorkoutSet(Base):
    __tablename__ = "workout_sets"
    __table_args__ = (UniqueConstraint("workout_log_id", "client_request_id", name="uq_workout_sets_client_request"),
                      UniqueConstraint("workout_log_id", "planned_item_id", "set_number", name="uq_workout_sets_plan_slot"))

    id: Mapped[int] = mapped_column(primary_key=True)
    workout_log_id: Mapped[int] = mapped_column(ForeignKey("workout_logs.id", ondelete="CASCADE"), index=True)
    exercise_id: Mapped[int] = mapped_column(ForeignKey("exercises.id"))
    set_number: Mapped[int] = mapped_column(Integer)
    client_request_id: Mapped[str | None] = mapped_column(String(36))
    # Historical assignment identifier, deliberately survives edits to the original template.
    planned_item_id: Mapped[int | None] = mapped_column(Integer)
    reps: Mapped[int | None] = mapped_column(Integer)
    duration_seconds: Mapped[int | None] = mapped_column(Integer)
    weight_kg: Mapped[float] = mapped_column(Float, default=0)
    assistance: Mapped[str | None] = mapped_column(String(80))  # band/attachment label, never kg
    effort: Mapped[str | None] = mapped_column(String(5))  # how this set felt: easy / ok / hard


class BodyMeasurement(Base):
    """One row per user per day; saving the same day again overwrites it."""

    __tablename__ = "body_measurements"
    __table_args__ = (UniqueConstraint("user_id", "measured_on"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    measured_on: Mapped[date] = mapped_column(Date)
    weight_kg: Mapped[float | None] = mapped_column(Float)
    waist_cm: Mapped[float | None] = mapped_column(Float)
    chest_cm: Mapped[float | None] = mapped_column(Float)
    hips_cm: Mapped[float | None] = mapped_column(Float)
    body_fat_pct: Mapped[float | None] = mapped_column(Float)


class AiRequest(Base):
    """One row per AI call — used for the per-user daily limit."""

    __tablename__ = "ai_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class AiSummary(Base):
    """Cached AI summary so reopening the screen doesn't cost another request."""

    __tablename__ = "ai_summaries"
    __table_args__ = (UniqueConstraint("user_id", "period", "day"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    period: Mapped[str] = mapped_column(String(10))  # day | week
    day: Mapped[date] = mapped_column(Date)
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class WaterIntake(Base):
    """Water drunk per user per day (one row per day)."""

    __tablename__ = "water_intake"
    __table_args__ = (UniqueConstraint("user_id", "day"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date)
    ml: Mapped[int] = mapped_column(Integer, default=0)


class WaterRequest(Base):
    """A stable Mini App request UUID, committed atomically with the day's water and rewards."""

    __tablename__ = "water_requests"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    request_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    day: Mapped[date] = mapped_column(Date)
    delta_ml: Mapped[int] = mapped_column(Integer)


class WeeklyQuest(Base):
    """This week's tasks, picked once per user per week (so they don't change mid-week)."""

    __tablename__ = "weekly_quests"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    week: Mapped[date] = mapped_column(Date, primary_key=True)  # the Monday, in the user's timezone
    code: Mapped[str] = mapped_column(String(20), primary_key=True)
    target: Mapped[int] = mapped_column(Integer)
    slot: Mapped[int] = mapped_column(Integer)  # display order


class Challenge(Base):
    """A group challenge among friends: a daily tick for N days ("30 дней без сладкого")."""

    __tablename__ = "challenges"

    id: Mapped[int] = mapped_column(primary_key=True)
    creator_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(60))
    emoji: Mapped[str] = mapped_column(String(8), default="🔥")
    days: Mapped[int] = mapped_column(Integer)
    start_day: Mapped[date] = mapped_column(Date)  # in the creator's calendar
    closed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class ChallengeMember(Base):
    __tablename__ = "challenge_members"

    challenge_id: Mapped[int] = mapped_column(ForeignKey("challenges.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)
    joined: Mapped[bool] = mapped_column(Boolean, default=False)  # False: invited, not answered yet


class Team(Base):
    """A team of friends with a shared weekly goal: workouts or kilograms lifted, everyone's part in one table (backend.api.teams)."""

    __tablename__ = "teams"

    id: Mapped[int] = mapped_column(primary_key=True)
    creator_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(40))
    goal_kind: Mapped[str] = mapped_column(String(10), default="workouts")  # workouts | tonnage (kg)
    goal: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    results_for: Mapped[date | None] = mapped_column(Date)  # the Monday of the last week whose results were sent


class TeamMember(Base):
    __tablename__ = "team_members"

    team_id: Mapped[int] = mapped_column(ForeignKey("teams.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)
    joined: Mapped[bool] = mapped_column(Boolean, default=False)  # False: invited, not answered yet


class ChallengeCheck(Base):
    __tablename__ = "challenge_checks"

    challenge_id: Mapped[int] = mapped_column(ForeignKey("challenges.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)


class MonthEntry(Base):
    """Taking part in the challenge of the month (one theme for everyone, backend.api.monthly). The result is kept
    when the month is closed: for the final message and the Stories card."""

    __tablename__ = "month_entries"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    month: Mapped[date] = mapped_column(Date, primary_key=True, index=True)  # the 1st
    theme: Mapped[str | None] = mapped_column(String(20))  # monthly.THEMES key, kept so a reordered list can't rename the past
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    closed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    score: Mapped[int | None] = mapped_column(Integer)
    rank: Mapped[int | None] = mapped_column(Integer)
    total: Mapped[int | None] = mapped_column(Integer)


class GroupChat(Base):
    """A Telegram group the bot was added to: a weekly rating of its members (backend.api.groups)."""

    __tablename__ = "group_chats"

    id: Mapped[int] = mapped_column(primary_key=True)
    chat_id: Mapped[int] = mapped_column(BigInteger, unique=True)  # changes once if a group becomes a supergroup
    title: Mapped[str] = mapped_column(String(128), default="")
    code: Mapped[str] = mapped_column(String(12), unique=True)  # t.me/<bot>?start=g<code>: join from outside the chat
    tz: Mapped[str | None] = mapped_column(String(64))  # whoever added the bot: the week and the posts follow it
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    results_for: Mapped[date | None] = mapped_column(Date)  # the Monday of the last week whose results were posted
    teased_for: Mapped[date | None] = mapped_column(Date)  # the Monday of the week with the midweek post done


class GroupMember(Base):
    __tablename__ = "group_members"

    group_id: Mapped[int] = mapped_column(ForeignKey("group_chats.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    cheered_on: Mapped[date | None] = mapped_column(Date)  # one "закончил тренировку" post a day per member


class MenuPoll(Base):
    """A meal plan's dishes sent to the family chat for a vote: 👍 / 👎 under each, one vote per person and dish. The
    balance of each dish goes into the sender's liked / disliked dishes, so the next plan follows the family."""
    __tablename__ = "menu_polls"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    chat_id: Mapped[int] = mapped_column(BigInteger)
    dishes: Mapped[list] = mapped_column(JSON)  # [{"id": recipe id, "name", "votes": {telegram id: "up" | "down"}}]
    message_id: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ShoppingList(Base):
    """A shopping list sent to a chat (a family group or the user's own chat with the bot): anyone there ticks items
    off with the buttons under the message, which is redrawn for everybody (backend.api.shopping)."""
    __tablename__ = "shopping_lists"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    chat_id: Mapped[int] = mapped_column(BigInteger)  # a group's chat id, or the user's own telegram id
    title: Mapped[str] = mapped_column(String(100))
    items: Mapped[list] = mapped_column(JSON)  # [{"name", "qty", "done": bool, "by": first name or null}]
    message_id: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class League(Base):
    """A weekly group of up to 20 people of one tier competing by XP (Duolingo-style)."""

    __tablename__ = "leagues"

    id: Mapped[int] = mapped_column(primary_key=True)
    week_start: Mapped[date] = mapped_column(Date, index=True)  # Monday, UTC
    tier: Mapped[int] = mapped_column(Integer)
    closed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class LeagueMember(Base):
    __tablename__ = "league_members"

    league_id: Mapped[int] = mapped_column(ForeignKey("leagues.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)


class MealSet(Base):
    """A user's usual meal ("Мой завтрак"): products with amounts, logged in one tap."""

    __tablename__ = "meal_sets"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(60))
    items: Mapped[list] = mapped_column(JSON)  # [{"product_id", "amount_g", "unit", "qty"}]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Recipe(Base):
    """A home dish built from catalog products; it is logged as its own product (per 100 g computed from these)."""

    __tablename__ = "recipes"

    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    ingredients: Mapped[list] = mapped_column(JSON)  # [{"product_id", "grams"}]
    cooked_g: Mapped[float | None] = mapped_column(Float)  # weighed after cooking; None = sum of ingredients
    servings: Mapped[int | None] = mapped_column(Integer)


class SearchMiss(Base):
    """A product search that found nothing, counted per day: tells the owner what to add to the catalog."""

    __tablename__ = "search_misses"

    q: Mapped[str] = mapped_column(String(100), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    count: Mapped[int] = mapped_column(Integer, default=1)


class Habit(Base):
    """A user's own daily check (sleep, steps, no sweets...). Archived, not deleted: past checks keep the streak."""

    __tablename__ = "habits"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(40))
    emoji: Mapped[str] = mapped_column(String(8), default="✅")
    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    remind_at: Mapped[str | None] = mapped_column(String(5))  # "HH:MM" in the user's zone; None = no reminder
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class HabitCheck(Base):
    """A habit ticked on a local day."""

    __tablename__ = "habit_checks"

    habit_id: Mapped[int] = mapped_column(ForeignKey("habits.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)


class Visit(Base):
    """A day the user opened the Mini App (UTC day): for the owner's /stats (active users, retention)."""

    __tablename__ = "visits"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)


# ---- Social: friends, duels, and messages the bot should send ----

class Cheer(Base):
    """👏 / 🔥 for a friend's workout: once per friend a day."""
    __tablename__ = "cheers"

    from_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    to_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    emoji: Mapped[str] = mapped_column(String(8))


class CoachLink(Base):
    """A client let a coach see their diary, workouts and weight (backend.api.coach): made as an invite with a code,
    taken by the coach through t.me/<bot>?start=c<code>; the client can end it any time."""
    __tablename__ = "coach_links"

    id: Mapped[int] = mapped_column(primary_key=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    coach_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)  # None: not taken yet
    code: Mapped[str] = mapped_column(String(16), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    summary_for: Mapped[date | None] = mapped_column(Date)  # the Monday whose weekly summary went to the coach


class Friendship(Base):
    """Stored both ways (a->b and b->a), so "my friends" is one simple query."""

    __tablename__ = "friendships"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    friend_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Duel(Base):
    """A friendly challenge: who gets more XP / workouts in `days` days. No stakes: the winner gets a bonus."""

    __tablename__ = "duels"

    id: Mapped[int] = mapped_column(primary_key=True)
    challenger_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    opponent_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    metric: Mapped[str] = mapped_column(String(10))  # xp | workouts
    days: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(10), default="pending")  # pending | active | declined | done
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    winner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))  # null + done = a draw
    rewarded: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")  # the win passed the anti-abuse rules


class ClientIntake(Base):
    """The client's extended questionnaire for a coach (sports history, health, analyses, lifestyle): see backend/api/intake.py.
    Health data: only with the health consent, erased when it is withdrawn, shown to a coach only if the client shared it."""
    __tablename__ = "client_intakes"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    data: Mapped[dict] = mapped_column(SealedJSON, nullable=False)
    share_with_coach: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Outbox(Base):
    """Messages for the bot to send (the API has no bot connection). kind: text | share."""

    __tablename__ = "outbox"

    id: Mapped[int] = mapped_column(primary_key=True)
    telegram_id: Mapped[int] = mapped_column(BigInteger)
    kind: Mapped[str] = mapped_column(String(10), default="text")
    text: Mapped[str] = mapped_column(Text)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))  # whose card to draw
    card: Mapped[dict | None] = mapped_column(JSON)  # a poster over the text: bot/posters.py queued()
    # other people the text names (user ids); null = nobody checked: such a text is not sent once the legal documents are published
    about: Mapped[list | None] = mapped_column(JSON(none_as_null=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    send_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # a delayed message (rest timer)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)



class Feedback(Base):
    """What users write to the team: ideas, bugs, a product with wrong numbers. Also sent to ADMIN_IDS in the chat."""

    __tablename__ = "feedback"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(10))  # idea | bug | product
    text: Mapped[str] = mapped_column(Text)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class HealthDiaryRecord(Base):
    """Local synthetic diary, isolated by owner. Never include in trainer/report queries."""
    __tablename__ = 'health_diary_records'
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    consent_version: Mapped[str] = mapped_column(String(32))
    consent_id: Mapped[str] = mapped_column(String(36))
    consent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    labs: Mapped[list[dict]] = mapped_column(SealedJSON, nullable=False, default=list)
    supplements: Mapped[list[dict]] = mapped_column(SealedJSON, nullable=False, default=list)
    intakes: Mapped[list[dict]] = mapped_column(SealedJSON, nullable=False, default=list)


class ActivitySession(Base):
    """Actual user-entered activity, separate from strength sets, XP and training cycle."""
    __tablename__ = "activity_sessions"
    __table_args__ = (
        UniqueConstraint("user_id", "request_id", name="uq_activity_session_request"),
        Index("ix_activity_session_owner_end", "user_id", "ended_at"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    request_id: Mapped[str] = mapped_column(String(36))
    request_fingerprint: Mapped[str] = mapped_column(String(64))
    session_type: Mapped[str] = mapped_column(String(24))
    activity_id: Mapped[str] = mapped_column(String(48))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    duration_seconds: Mapped[int] = mapped_column(Integer)
    distance_km: Mapped[float | None] = mapped_column(Float)
    rpe: Mapped[int | None] = mapped_column(SmallInteger)
    variant_code: Mapped[str | None] = mapped_column(String(5))
    weight_kg: Mapped[float | None] = mapped_column(Float)
    age: Mapped[int | None] = mapped_column(SmallInteger)
    energy_method: Mapped[str | None] = mapped_column(String(48))
    gross_kcal: Mapped[int | None] = mapped_column(Integer)
    active_kcal: Mapped[int | None] = mapped_column(Integer)


class ActivitySessionCancellation(Base):
    """Only random request IDs survive deletion, to defeat delayed retries."""
    __tablename__ = "activity_session_cancellations"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    request_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    cancelled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
