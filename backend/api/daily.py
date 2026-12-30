"""Water tracker and the last-7-days overview (week rings + streak)."""
from datetime import date, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from backend.database.food_history import nutrient_col
from backend.api.deps import get_or_create_user, telegram_user
from backend.database import economy as economy_v2
from backend.core import body_facts, clock
from backend.core.nutrition import daily_targets, day_goals
from backend.core.week_recap import is_strike_day
from backend.database.db import AsyncSession, get_session
from backend.database.models import DailyCheckin, FoodLog, FrozenDay, HabitCheck, Outbox, Product, Profile, ReminderSettings, User, WaterIntake, WaterRequest, WorkoutLog
from backend.database.rewards import award_xp, revoke_xp, sync_evolution

router = APIRouter(prefix="/api")
GLASS_ML = 250
MAX_ML = 6000


def local_start(d: date) -> datetime:
    return clock.local_start(d)


def water_goal(profile: Profile | None) -> int:
    """~33 ml per kg, rounded to a glass, within 1.5–4 l."""
    if profile is None:
        return 2000
    ml = round(profile.weight_kg * 33 / GLASS_ML) * GLASS_ML
    return min(4000, max(1500, ml))


@router.get("/water")
async def get_water(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    row = await session.scalar(select(WaterIntake).where(WaterIntake.user_id == user.id, WaterIntake.day == clock.today()))
    return {"ml": row.ml if row else 0, "goal_ml": water_goal(await session.get(Profile, user.id))}


class WaterIn(BaseModel):
    delta_ml: int = Field(ge=-1000, le=1000)  # +250 a glass, -250 to undo
    day: date | None = None
    client_request_id: UUID | None = None  # new Mini App requests; legacy bot/client deltas still work


@router.post("/water")
async def add_water(body: WaterIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    # Serialize water deltas and reward settlement (including bot/legacy writes) per account.
    # This transaction also contains the request receipt; no commit gap after the delta.
    await session.scalar(select(User.id).where(User.id == user.id).with_for_update())
    request_id = str(body.client_request_id) if body.client_request_id else None
    goal = water_goal(await session.get(Profile, user.id))
    if request_id:
        previous = await session.get(WaterRequest, (user.id, request_id))
        if previous is not None:
            if previous.day != body.day or previous.delta_ml != body.delta_ml:
                raise HTTPException(409, "Запрос уже использован для другой записи воды")
            ml = await session.scalar(select(WaterIntake.ml).where(
                WaterIntake.user_id == user.id, WaterIntake.day == previous.day))
            return {"ml": ml or 0, "goal_ml": goal, "xp_awarded": 0, "xp_revoked": 0}
        # Keep the tap's original calendar day. Never silently move a stale UUID to today.
        if body.day is None or not clock.today() - timedelta(days=30) <= body.day <= clock.today():
            raise HTTPException(422, "Можно записать воду только за последние 30 дней")
        today = body.day
        session.add(WaterRequest(user_id=user.id, request_id=request_id, day=today, delta_ml=body.delta_ml))
    else:
        today = clock.recent_day(body.day)
    # atomic upsert so two quick taps can't lose a glass; result clamped to 0..MAX_ML
    ml = await session.scalar(
        insert(WaterIntake)
        .values(user_id=user.id, day=today, ml=max(0, min(MAX_ML, body.delta_ml)))
        .on_conflict_do_update(
            index_elements=["user_id", "day"],
            set_={"ml": func.least(MAX_ML, func.greatest(0, WaterIntake.ml + body.delta_ml))},
        )
        .returning(WaterIntake.ml)
    )
    xp = revoked = 0
    if await economy_v2.managed(session,user.id):
        xp,revoked=await economy_v2.water(session,user.id,today,ml,goal,body.day in (None,today))
    elif ml >= goal and today >= clock.today() - timedelta(days=1):
        xp = await award_xp(session, user.id, "water_goal", f"water:{today}", commit=False)
    elif ml < goal:  # poured back below the goal: "+3 l, undo" doesn't pay
        revoked = await revoke_xp(session, user.id, f"water:{today}", commit=False)
    await sync_evolution(session, user.id, "like_water")
    await session.commit()
    return {"ml": ml, "goal_ml": goal, "xp_awarded": xp, "xp_revoked": revoked}


async def active_days(session: AsyncSession, user: User, since: date) -> dict[date, dict]:
    """Per local day since `since`: kcal eaten, water ml, completed workouts, habits ticked."""
    start = local_start(since)
    days: dict[date, dict] = {}

    def bucket(d: date) -> dict:
        return days.setdefault(d, {"kcal": 0.0, "water_ml": 0, "workouts": 0})

    rows = await session.execute(
        select(FoodLog.logged_at, FoodLog.amount_g, nutrient_col("kcal"))
        .join(Product, Product.id == FoodLog.product_id)
        .where(FoodLog.user_id == user.id, FoodLog.logged_at >= start)
    )
    for logged_at, grams, kcal in rows:
        bucket(logged_at.astimezone(clock.tz()).date())["kcal"] += kcal * grams / 100
    for w in await session.scalars(select(WaterIntake).where(WaterIntake.user_id == user.id, WaterIntake.day >= since)):
        bucket(w.day)["water_ml"] = w.ml
    for done in await session.scalars(
        select(WorkoutLog.completed_at).where(WorkoutLog.user_id == user.id, WorkoutLog.completed_at >= start)
    ):
        bucket(done.astimezone(clock.tz()).date())["workouts"] += 1
    for d in await session.scalars(select(HabitCheck.day).where(HabitCheck.user_id == user.id, HabitCheck.day >= since)):
        bucket(d)["habits"] = bucket(d).get("habits", 0) + 1
    return days


def is_active(v: dict) -> bool:
    return bool(v.get("frozen") or is_strike_day(v))


def streak(days: dict[date, dict], today: date) -> int:
    """Consecutive active (or frozen) days up to today; today may still be empty without breaking the streak."""
    active = {d for d, v in days.items() if is_active(v)}
    d = today if today in active else today - timedelta(days=1)
    n = 0
    while d in active:
        n += 1
        d -= timedelta(days=1)
    return n


MAX_FREEZES = 2


async def streak_state(session: AsyncSession, user: User, today: date) -> tuple[int, dict[date, dict]]:
    """Current streak and per-day activity, after spending freezes on a fresh gap and granting earned ones."""
    # shortcut: streak looks back at most a year; extend if anyone gets there
    days = await active_days(session, user, today - timedelta(days=365))
    for d in await session.scalars(select(FrozenDay.day).where(FrozenDay.user_id == user.id, FrozenDay.day >= today - timedelta(days=365))):
        days.setdefault(d, {"kcal": 0.0, "water_ml": 0, "workouts": 0})["frozen"] = True
    if await economy_v2.managed(session,user.id):
        return streak(days,today),days  # preview never consumes legacy paid freezes on GET
    # missed days right before today (today itself can still be filled) are covered if there are enough freezes
    gap, d = [], today - timedelta(days=1)
    while (d not in days or not is_active(days[d])) and len(gap) < user.streak_freezes:
        gap.append(d)
        d -= timedelta(days=1)
    if gap and d in days and is_active(days[d]):
        for g in gap:
            await session.execute(insert(FrozenDay).values(user_id=user.id, day=g).on_conflict_do_nothing())
            days[g] = {"kcal": 0.0, "water_ml": 0, "workouts": 0, "frozen": True}
        user.streak_freezes -= len(gap)
        await session.commit()
    n = streak(days, today)
    if n >= 7:
        first = (today if today in days and is_active(days[today]) else today - timedelta(days=1)) - timedelta(days=n - 1)
        for k in range(7, n + 1, 7):  # each full week of this streak, once
            if await award_xp(session, user.id, "streak_week", f"streak:{first}:{k}"):
                await session.refresh(user)
                user.streak_freezes = min(MAX_FREEZES, user.streak_freezes + 1)
                await session.commit()
    return n, days


@router.get("/week")
async def week(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    today = clock.today()
    n, days = await streak_state(session, user, today)
    last7 = [today - timedelta(days=i) for i in range(6, -1, -1)]
    empty = {"kcal": 0.0, "water_ml": 0, "workouts": 0}
    rows = [{"date": d.isoformat(), **{**empty, **days.get(d, {})}, "kcal": round(days.get(d, empty)["kcal"]),
             "frozen": bool(days.get(d, {}).get("frozen")),
             "strike": is_strike_day(days.get(d, empty))} for d in last7]
    profile = await session.get(Profile, user.id)
    if profile:
        day_goals(daily_targets(profile.sex, profile.birth_year, profile.height_cm, profile.weight_kg, profile.activity,
                                profile.goal, profile.kcal_override), profile, rows)
    return {"streak": n, "freezes": user.streak_freezes, "days": rows}


MILESTONES = (7, 14, 30, 60, 100, 200, 365)
CALENDAR_DAYS = 35  # five full-looking weeks, the first one cut at the person's own start


def best_run(active: set[date]) -> int:
    best = run = 0
    prev = None
    for d in sorted(active):
        run = run + 1 if prev and d - prev == timedelta(days=1) else 1
        best, prev = max(best, run), d
    return best


def weak_weekday(days: dict[date, dict], today: date) -> int | None:
    """The weekday (0 = Monday) that most often stays empty over the last eight weeks; only when there is enough history and one clear loser."""
    start = max(min((d for d, v in days.items() if is_active(v)), default=today), today - timedelta(days=55))
    span = [start + timedelta(days=i) for i in range((today - start).days)]  # up to yesterday: today may still fill in
    if len(span) < 28:
        return None
    miss = [0] * 7
    seen = [0] * 7
    for d in span:
        seen[d.weekday()] += 1
        if not is_active(days.get(d, {"kcal": 0, "water_ml": 0, "workouts": 0})):
            miss[d.weekday()] += 1
    rate = sorted(((miss[w] / seen[w], w) for w in range(7) if seen[w]), reverse=True)
    if rate[0][0] >= .4 and rate[0][0] - rate[1][0] >= .15:
        return rate[0][1]
    return None


@router.get("/streak")
async def streak_details(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """What stands behind the number on the home screen: calendar, record, freezes, the next milestone, what saves today."""
    from backend.core.gamification import xp_for_rule

    user = await get_or_create_user(tg, session)
    today = clock.today()
    n, days = await streak_state(session, user, today)
    active = {d for d, v in days.items() if is_active(v)}
    first = min(active, default=today)
    cal = []
    for i in range(CALENDAR_DAYS - 1, -1, -1):
        d = today - timedelta(days=i)
        v = days.get(d)
        state = "none" if d < first else "frozen" if v and v.get("frozen") else "on" if d in active else "today" if d == today else "off"
        cal.append({"date": d.isoformat(), "state": state})
    today_done = today in active
    started = (today if today_done else today - timedelta(days=1)) - timedelta(days=n - 1) if n else None
    nxt = next((m for m in MILESTONES if m > n), None)
    return {
        "streak": n, "best": max(best_run(active), n), "started": started.isoformat() if started else None,
        "today_done": today_done, "freezes": user.streak_freezes, "max_freezes": MAX_FREEZES,
        "next_milestone": nxt, "to_next_week": 7 - n % 7, "week_xp": xp_for_rule("streak_week"),
        "active_30": sum(1 for i in range(30) if today - timedelta(days=i) in active),
        "weak_weekday": weak_weekday(days, today), "days": cal,
    }


# ---- Reminder settings (the bot sends them, see backend/bot/reminders.py) ----

HHMM = r"^([01]\d|2[0-3]):[0-5]\d$"
REMINDER_FIELDS = ("meals", "water", "streak", "weekly", "workout", "checkin", "habits", "tidy", "breakfast_at", "lunch_at", "dinner_at", "streak_at",
                   "weekly_at", "workout_at", "checkin_at")
REMINDER_DEFAULTS = {"meals": True, "water": True, "streak": True, "weekly": True, "workout": True, "checkin": True, "habits": True, "tidy": True,
                     "breakfast_at": "10:00", "lunch_at": "14:00", "dinner_at": "20:00", "streak_at": "21:00", "weekly_at": "19:00",
                     "workout_at": "17:30", "checkin_at": "09:00"}


class RemindersIn(BaseModel):
    meals: bool
    water: bool
    streak: bool
    weekly: bool = True  # optional: older clients don't send it
    weekly_at: str = Field(default="19:00", pattern=HHMM)
    workout: bool = True  # optional: older clients don't send it
    workout_at: str = Field(default="17:30", pattern=HHMM)
    checkin: bool = True  # optional: older clients don't send it
    habits: bool = True  # optional: older clients don't send it
    tidy: bool = True  # optional: older clients don't send it
    checkin_at: str = Field(default="09:00", pattern=HHMM)
    breakfast_at: str = Field(pattern=HHMM)
    lunch_at: str = Field(pattern=HHMM)
    dinner_at: str = Field(pattern=HHMM)
    streak_at: str = Field(pattern=HHMM)


@router.get("/reminders")
async def get_reminders(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    cfg = await session.get(ReminderSettings, user.id)
    return {k: getattr(cfg, k) for k in REMINDER_FIELDS} if cfg else REMINDER_DEFAULTS


def next_reminder(cfg: dict, now: datetime) -> dict | None:
    """The nearest reminder time from the settings (local "HH:MM"), today or tomorrow. Whether it is sent depends on the
    day: a list with nothing left on it is not sent."""
    times = []
    if cfg.get("checkin"):
        times.append((cfg.get("checkin_at") or "09:00", "как спалось"))
    if any(cfg.get(k, True) for k in ("meals", "water", "workout", "habits", "streak")):
        times += [(cfg["lunch_at"], "что осталось на сегодня"), (cfg["dinner_at"], "что осталось на сегодня")]
    if not times:
        return None
    later = sorted(t for t in times if t[0] > now.strftime("%H:%M"))
    at, what = later[0] if later else min(times)
    return {"at": at, "what": what, "tomorrow": not later}


@router.get("/reminders/next")
async def get_next_reminder(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    cfg = await session.get(ReminderSettings, user.id)
    return next_reminder({k: getattr(cfg, k) for k in REMINDER_FIELDS} if cfg else REMINDER_DEFAULTS, clock.now())


@router.post("/reminders/test")
async def test_reminder(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """A message through the bot right now: shows the whole path works (the bot is running and may write to the chat)."""
    user = await get_or_create_user(tg, session)
    m = Outbox(telegram_id=user.telegram_id, kind="text", text="🔔 Проверка: напоминания Nextly приходят в этот чат.", about=[])
    session.add(m)
    await session.commit()
    return {"id": m.id}


@router.get("/reminders/test/{mid}")
async def test_reminder_state(mid: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    m = await session.get(Outbox, mid)
    if m is None or m.telegram_id != user.telegram_id:
        return {"sent": False}
    return {"sent": m.sent_at is not None}


@router.put("/reminders")
async def save_reminders(body: RemindersIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await session.execute(
        insert(ReminderSettings).values(user_id=user.id, **body.model_dump())
        .on_conflict_do_update(index_elements=["user_id"], set_=body.model_dump())
    )
    await session.commit()
    return body.model_dump()


# ---- Morning check-in: sleep and energy ----

SLEEP = {1: "меньше 6 ч", 2: "6–7 ч", 3: "7–8 ч", 4: "8+ ч"}
ENERGY = {1: "мало сил", 2: "нормально", 3: "бодро"}
SLEEP_HOURS = {1: 5.5, 2: 6.5, 3: 7.5, 4: 8.5}  # the middle of each answer: "<6", "6–7", "7–8", "8+"


class CheckinIn(BaseModel):
    sleep: int | None = Field(default=None, ge=1, le=4)
    energy: int | None = Field(default=None, ge=1, le=3)
    quality: int | None = Field(default=None, ge=1, le=3)


def checkin_complete(c: DailyCheckin | None) -> bool:
    return bool(c and (c.completed_at is not None or all(v is not None for v in (c.sleep, c.quality, c.energy))))


async def write_checkin(session: AsyncSession, user, day: date, values: dict, *, detailed: bool = False) -> None:
    """Lock one day's row so the first completion timestamp never moves on retries or edits.
    Legacy completed records with no timestamp remain complete, with no grace window.
    The caller owns the transaction (a detailed diary is saved atomically with its quick fields).
    """
    await economy_v2.lock_if_managed(session,user.id)
    await session.execute(insert(DailyCheckin).values(user_id=user.id, day=day).on_conflict_do_nothing())
    row = await session.scalar(select(DailyCheckin).where(DailyCheckin.user_id == user.id, DailyCheckin.day == day).with_for_update().execution_options(populate_existing=True))
    was_complete = checkin_complete(row)
    for key, value in values.items():
        if value is not None:
            setattr(row, key, value)
    if not was_complete and (detailed or checkin_complete(row)):
        row.completed_at = clock.now()
    if checkin_complete(row):
        await economy_v2.sleep(session,user.id,day)


async def save_checkin(session: AsyncSession, user, sleep: int | None, energy: int | None, quality: int | None = None) -> None:
    """Today's answers; one call may carry only one of them (the bot asks sleep, its quality, then energy)."""
    await write_checkin(session, user, clock.today(), {"sleep": sleep, "energy": energy, "quality": quality})
    await session.commit()


async def checkin_insight(session: AsyncSession, user) -> str | None:
    """After a few weeks: how sleep goes with eating and training. None until both kinds of nights have 4+ days each."""
    from backend.database.models import WorkoutSet

    since = clock.today() - timedelta(days=42)
    rows = list(await session.execute(select(DailyCheckin.day, DailyCheckin.sleep).where(
        DailyCheckin.user_id == user.id, DailyCheckin.day >= since, DailyCheckin.day < clock.today(), DailyCheckin.sleep.is_not(None))))
    good = {d for d, s in rows if s >= 3}
    bad = {d for d, s in rows if s <= 2}
    if len(good) < 4 or len(bad) < 4:
        return None
    kcal: dict = {}
    for at, g, k in await session.execute(select(FoodLog.logged_at, FoodLog.amount_g, nutrient_col("kcal")).join(Product, Product.id == FoodLog.product_id)
                                          .where(FoodLog.user_id == user.id, FoodLog.logged_at >= local_start(since))):
        d = clock.local(at).date()
        kcal[d] = kcal.get(d, 0) + g * k / 100
    volume: dict = {}
    for at, w, r in await session.execute(select(WorkoutLog.started_at, WorkoutSet.weight_kg, WorkoutSet.reps)
                                          .join(WorkoutSet, WorkoutSet.workout_log_id == WorkoutLog.id)
                                          .where(WorkoutLog.user_id == user.id, WorkoutLog.started_at >= local_start(since))):
        d = clock.local(at).date()
        volume[d] = volume.get(d, 0) + (w or 0) * (r or 0)

    def avg(days, data):
        vals = [data[d] for d in days if data.get(d)]
        return sum(vals) / len(vals) if len(vals) >= 3 else None

    parts = []
    kg, kb = avg(good, kcal), avg(bad, kcal)
    if kg and kb and abs(kb - kg) >= 150:
        parts.append(f"съедаешь на {round(abs(kb - kg), -1):.0f} ккал {'меньше' if kg < kb else 'больше'}")
    vg, vb = avg(good, volume), avg(bad, volume)
    if vg and vb and abs(vg - vb) / max(vg, vb) >= 0.1:
        parts.append(f"поднимаешь за тренировку на {abs(round((vg - vb) / vb * 100))}% {'больше' if vg > vb else 'меньше'}")
    return f"В дни после сна 7+ часов ты {' и '.join(parts)}." if parts else None


@router.get("/checkin")
async def get_checkin(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    today = clock.today()
    c = await session.get(DailyCheckin, (user.id, today))
    complete = checkin_complete(c)
    # A previous detailed preview may predate the completion column; do not re-open it.
    if not complete and user.telegram_id < 0:
        from backend.api.sleep_diary import SleepDiary, detailed_enabled
        if detailed_enabled(user):
            complete = await session.get(SleepDiary, (user.id, today)) is not None
    profile = await session.get(Profile, user.id)
    tip = c and profile and body_facts.sleep_tip(profile.sex, c.sleep)  # a short night today: why sleep matters
    return {"date": today.isoformat(), "sleep": c and c.sleep, "quality": c and c.quality, "energy": c and c.energy,
            "insight": tip or await checkin_insight(session, user), "complete": complete, "completed_at": c and c.completed_at}


@router.post("/checkin")
async def post_checkin(body: CheckinIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await save_checkin(session, user, body.sleep, body.energy, body.quality)
    return await get_checkin(tg, session)
