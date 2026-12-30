"""Progress over time (charts) and achievements."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select, or_
from sqlalchemy.dialects.postgresql import insert

from backend.database.food_history import day_totals, nutrient_col
from backend.api.daily import is_active, local_start, streak_state, water_goal
from backend.api.deps import get_or_create_user, telegram_user
from backend.api.saved_meal_plan import adherence
from backend.api.social import notify
from backend.core.nutrition import MIN_CALORIES, cycle, daily_targets, day_goals
from backend.core.gamification import EVOLUTIONS, level_progress, xp_for_rule
from backend.core.streetlift_records import STREETLIFT_IDS, valid_mass
from backend.core import clock
from backend.database.db import AsyncSession, get_session
from backend.database.rewards import award_xp, sync_evolution
from backend.database.models import (
    BodyMeasurement, Exercise, FoodLog, Product, Profile, ReminderSent, User, UserAchievement, WaterIntake, WorkoutLog, WorkoutSet, XpEvent,
)

router = APIRouter(prefix="/api")


def targets(profile: Profile | None) -> dict | None:
    if profile is None:
        return None
    return daily_targets(profile.sex, profile.birth_year, profile.height_cm, profile.weight_kg, profile.activity, profile.goal,
                         profile.kcal_override)


async def trained_today(session: AsyncSession, user_id: int) -> bool:
    return bool(await session.scalar(select(WorkoutLog.id).where(
        WorkoutLog.user_id == user_id, WorkoutLog.completed_at.is_not(None), WorkoutLog.started_at >= local_start(clock.today())).limit(1)))


def for_day(profile: Profile | None, t: dict | None, trained: bool) -> dict | None:
    """Today's norm: more carbs on a training day, a bit less on a rest day (backend.core.nutrition.cycle)."""
    if profile is None or t is None:
        return t
    return cycle(t, profile.height_cm, profile.weight_kg, profile.training_days, clock.today().weekday(), trained, minimum_calories=MIN_CALORIES[profile.sex])


async def today_targets(session: AsyncSession, user: User, profile: Profile | None) -> dict | None:
    return for_day(profile, targets(profile), profile is not None and await trained_today(session, user.id))


async def daily_series(session: AsyncSession, user: User, since: date, until: date, *, include_logged: bool = False) -> list[dict]:
    """One row per local day in [since, until]: kcal, macros, water, completed workouts (zeros for empty days)."""
    rows = {since + timedelta(days=i): {"kcal": 0.0, "protein": 0.0, "fat": 0.0, "carbs": 0.0, "water_ml": 0, "workouts": 0}
            for i in range((until - since).days + 1)}
    start, end = local_start(since), local_start(until + timedelta(days=1))
    food = await session.execute(
        select(FoodLog.logged_at, FoodLog.amount_g, nutrient_col("kcal"), nutrient_col("protein_g"), nutrient_col("fat_g"), nutrient_col("carbs_g"))
        .join(Product, Product.id == FoodLog.product_id)
        .where(FoodLog.user_id == user.id, FoodLog.logged_at >= start, FoodLog.logged_at < end)
    )
    per_day: dict[date, list[dict]] = {}
    for at, grams, kcal, p, f, c in food:
        day = at.astimezone(clock.tz()).date()
        if day in rows:
            k = grams / 100
            per_day.setdefault(day, []).append({"kcal": kcal*k, "protein_g": p*k, "fat_g": f*k, "carbs_g": c*k})
    for day, entries in per_day.items():
        t = day_totals(entries)
        rows[day].update(kcal=t["kcal"], protein=t["protein_g"], fat=t["fat_g"], carbs=t["carbs_g"])
    for w in await session.scalars(
        select(WaterIntake).where(WaterIntake.user_id == user.id, WaterIntake.day >= since, WaterIntake.day <= until)
    ):
        rows[w.day]["water_ml"] = w.ml
    for done in await session.scalars(
        select(WorkoutLog.completed_at).where(
            WorkoutLog.user_id == user.id, WorkoutLog.completed_at >= start, WorkoutLog.completed_at < end
        )
    ):
        r = rows.get(done.astimezone(clock.tz()).date())
        if r:
            r["workouts"] += 1
    return [{"date": d.isoformat(), **r, **({"food_logged": d in per_day} if include_logged else {})} for d, r in rows.items()]


@router.get("/food-calendar")
async def food_calendar(month: str = Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$"), tg: dict = Depends(telegram_user),
                        session: AsyncSession = Depends(get_session)):
    """The diary's month for the calendar: calories per logged day and the norm, to colour the days."""
    user = await get_or_create_user(tg, session)
    first = date.fromisoformat(f"{month}-01")
    last = min((first + timedelta(days=32)).replace(day=1) - timedelta(days=1), clock.today())
    if last < first or first < clock.today() - timedelta(days=400):
        return {"days": {}, "goal": None}
    t = targets(await session.get(Profile, user.id))
    series = await daily_series(session, user, first, last, include_logged=True)
    return {"days": {r["date"]: r["kcal"] for r in series if r["food_logged"]}, "goal": t["calories"] if t else None}


@router.get("/stats")
async def stats(
    days: int = Query(30, ge=7, le=366), tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)
):
    user = await get_or_create_user(tg, session)
    today = clock.today()
    since = today - timedelta(days=days - 1)
    profile = await session.get(Profile, user.id)
    t = targets(profile)

    weight = await session.execute(
        select(BodyMeasurement.measured_on, BodyMeasurement.weight_kg)
        .where(BodyMeasurement.user_id == user.id, BodyMeasurement.weight_kg.is_not(None), BodyMeasurement.measured_on >= since)
        .order_by(BodyMeasurement.measured_on)
    )

    # best working set per exercise per workout day: heaviest weight, then most reps
    sets = await session.execute(
        select(Exercise.id, Exercise.name, WorkoutLog.started_at, WorkoutSet.weight_kg, WorkoutSet.reps,
               Exercise.source_id,WorkoutLog.bodyweight_kg)
        .join(WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id)
        .join(Exercise, Exercise.id == WorkoutSet.exercise_id)
        .where(WorkoutLog.user_id == user.id, WorkoutLog.started_at >= local_start(since), WorkoutSet.reps.is_not(None),
               or_(Exercise.source_id.is_(None),Exercise.source_id.notin_({"Band_Assisted_Pull-Up","NEXTLY_Wall_Pushup","Incline_Push-Up"})))
        .order_by(WorkoutLog.started_at)
    )
    best: dict[int, dict] = {}
    for ex_id, name, at, kg, reps, source_id, bw in sets:
        added=source_id in STREETLIFT_IDS
        e = best.setdefault(ex_id, {"id": ex_id, "name": name, "points": {},**({"load_mode":"added"} if added else {})})
        d = at.astimezone(clock.tz()).date().isoformat()
        cur = e["points"].get(d)
        if cur is None or (kg, reps) > (cur["kg"], cur["reps"]):
            point={"date": d, "kg": kg, "reps": reps}
            if added:
                point.update(bodyweight_kg=bw if valid_mass(bw,30,300) else None,
                             total_kg=round(bw+kg,1) if valid_mass(bw,30,300) else None)
            e["points"][d] = point
    exercises = sorted(
        ({**e, "points": list(e["points"].values())} for e in best.values()), key=lambda e: -len(e["points"])
    )[:12]

    series = await daily_series(session, user, since, today, include_logged=True)
    day_goals(t, profile, series)
    return {
        "days": series,
        "goal": {"calories": t["calories"], "protein": t["protein"], "fat": t["fat"], "carbs": t["carbs"],
                 "water_ml": water_goal(profile)} if t else None,
        "weight": [{"date": d.isoformat(), "kg": kg} for d, kg in weight],
        "exercises": exercises,
        "plan": await adherence(session, user.id),  # the meal plan kept so far
    }



# ---- Achievements: computed from the user's data; unlocking is stored once (+25 XP, celebration shown once) ----

# code -> (icon, title, what to do, metric, target)
ACHIEVEMENTS = [
    ("first_water", "💧", "Первая вода", "Запиши первый приём воды", "water_first", 1),
    ("first_meal", "🥄", "Первый шаг", "Запиши первый приём пищи", "meals", 1),
    ("first_workout", "💪", "Первая тренировка", "Заверши тренировку", "workouts", 1),
    ("streak_3", "🔥", "Разогрев", "3 дня подряд", "best_streak", 3),
    ("streak_7", "🔥", "Неделя", "7 дней подряд", "best_streak", 7),
    ("streak_30", "🏆", "Месяц без пропусков", "30 дней подряд", "best_streak", 30),
    ("streak_100", "💎", "Сотня", "100 дней подряд", "best_streak", 100),
    ("water_7", "💧", "Водный баланс", "7 дней с нормой воды", "water_days", 7),
    ("glasses_100", "🥛", "100 стаканов", "Выпей 25 литров воды", "water_glasses", 100),
    ("norm_7", "🎯", "Точно в цель", "7 дней в норме калорий (±10%)", "norm_days", 7),
    ("workouts_10", "🏋️", "Десятка", "10 тренировок", "workouts", 10),
    ("workouts_50", "🦾", "Железный", "50 тренировок", "workouts", 50),
    ("measure_4", "📏", "Под контролем", "4 замера веса", "weighings", 4),
    ("level_5", "⭐", "Пятый уровень", "Достигни 5 уровня", "level", 5),
]


async def metrics(session: AsyncSession, user: User) -> dict[str, int]:
    today = clock.today()
    _, days = await streak_state(session, user, today)
    best, run = 0, 0
    for i in range(366):  # longest run of active days in the last year
        d = today - timedelta(days=365 - i)
        run = run + 1 if d in days and is_active(days[d]) else 0
        best = max(best, run)
    profile = await session.get(Profile, user.id)
    t, w_goal = targets(profile), water_goal(profile)
    water = list(await session.scalars(select(WaterIntake.ml).where(WaterIntake.user_id == user.id)))
    return {
        "meals": await session.scalar(select(func.count(FoodLog.id)).where(FoodLog.user_id == user.id)) or 0,
        "workouts": await session.scalar(
            select(func.count(WorkoutLog.id)).where(WorkoutLog.user_id == user.id, WorkoutLog.completed_at.is_not(None))
        ) or 0,
        "best_streak": best,
        "water_days": sum(ml >= w_goal for ml in water),
        "water_glasses": sum(water) // 250,
        "water_first": int(any(ml > 0 for ml in water)),
        "norm_days": sum(1 for v in days.values() if t and abs(v["kcal"] - t["calories"]) <= 0.1 * t["calories"]),
        "weighings": await session.scalar(
            select(func.count(BodyMeasurement.id)).where(BodyMeasurement.user_id == user.id, BodyMeasurement.weight_kg.is_not(None))
        ) or 0,
        "level": level_progress(user.xp)["level"],
    }


async def unlock(session: AsyncSession, user: User) -> dict[str, int]:
    """Store the simple badges the numbers have reached (+25 XP each, once) and return the numbers."""
    m = await metrics(session, user)
    for code, *_, metric, target in ACHIEVEMENTS:
        if m[metric] >= target:
            if await session.scalar(insert(UserAchievement).values(user_id=user.id, code=code).on_conflict_do_nothing()
                                    .returning(UserAchievement.code)):
                await award_xp(session, user.id, "achievement", f"achievement:{code}", commit=False)
    return m


async def badge_posters(session: AsyncSession) -> int:
    """New badges and round levels as posters in the chat, for people active right now. Run by the bot every minute.
    At most one badge poster in 20 hours: the next one takes the badges that came in between."""
    now, sent = clock.now(), 0
    recent = (await session.execute(select(XpEvent.user_id, func.sum(XpEvent.xp)).where(
        XpEvent.created_at >= now - timedelta(minutes=5)).group_by(XpEvent.user_id))).all()
    for user_id, gained in recent:
        user = await session.scalar(select(User).where(User.id == user_id).with_for_update())
        clock.use_tz(user.device_tz)
        try:
            await unlock(session, user)
            for code in EVOLUTIONS:
                await sync_evolution(session, user_id, code)
        finally:
            clock.use_tz(None)
        level = level_progress(user.xp)["level"]
        round_level = level // 5 * 5
        # level 5 has its own badge; an old level is not news
        if round_level >= 10 and level_progress(max(0, user.xp - gained))["level"] < round_level and await remember(session, user_id, f"level:{round_level}"):
            notify(session, user, f"⭐ Новый уровень: {round_level}! Так держать.", card={
                "kind": "result", "scene": "award", "icon": "bars", "title": "Новый", "word": "уровень!", "right": "Уровень", "big": str(round_level),
                "unit": "уровень", "note": "Каждая запись и тренировка приближали к нему", "items": [["flame", f"{user.xp:,}".replace(",", " "), "всего XP"]]}, about=[])
            sent += 1
        last = await session.scalar(select(func.max(ReminderSent.sent_at)).where(ReminderSent.user_id == user_id, ReminderSent.key.like("badge:%")))
        if last and last > now - timedelta(hours=20):
            await session.commit()
            continue
        rows = list(await session.scalars(select(UserAchievement).where(
            UserAchievement.user_id == user_id, UserAchievement.unlocked_at > max(last or now - timedelta(days=2), now - timedelta(days=2)))))
        if rows:
            best = max(rows, key=lambda r: (r.code.partition(":")[2] or "0", r.unlocked_at, r.code))
            code, _, stage = best.code.partition(":")
            simple = next((a for a in ACHIEVEMENTS if a[0] == code), None)
            title, hint = (simple[2], simple[3]) if simple else (EVOLUTIONS[code][0], f"{EVOLUTIONS[code][3]}: {EVOLUTIONS[code][2][int(stage) - 1]}")
            have = await session.scalar(select(func.count()).select_from(UserAchievement).where(UserAchievement.user_id == user_id))
            await remember(session, user_id, f"badge:{now:%Y-%m-%d-%H%M}")
            xp = xp_for_rule("achievement") * len(rows)
            notify(session, user, f"🏅 Новое достижение: «{title}». {hint}. +{xp} XP", card={
                "kind": "badge", "code": code if simple else f"{code}_1", "title": title, "hint": hint, "xp": xp, "have": have, "more": len(rows) - 1}, about=[])
            sent += 1
        await session.commit()
    return sent


async def remember(session: AsyncSession, user_id: int, key: str) -> bool:
    """True the first time: this message has not been sent yet."""
    return bool(await session.scalar(insert(ReminderSent).values(user_id=user_id, key=key).on_conflict_do_nothing().returning(ReminderSent.key)))


@router.get("/achievements")
async def achievements(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """All badges with progress. `new` lists ones unlocked but not celebrated yet; POST /achievements/seen clears it."""
    user = await get_or_create_user(tg, session)
    await session.scalar(select(User.id).where(User.id == user.id).with_for_update())
    m = await unlock(session, user)
    got = {a.code: a for a in await session.scalars(select(UserAchievement).where(UserAchievement.user_id == user.id))}
    items = [{"code": code, "icon": icon, "title": title, "hint": hint, "progress": min(m[metric], target), "target": target,
              "unlocked_at": got[code].unlocked_at.isoformat() if code in got else None}
             for code, icon, title, hint, metric, target in ACHIEVEMENTS]
    new = [i for i in items if i["code"] in got and not got[i["code"]].seen]
    for code in EVOLUTIONS:
        evolved = await sync_evolution(session, user.id, code)
        if evolved.pop("unseen"):
            new.append(evolved)
        items.append(evolved)
    # Active means a user with a recorded activity reward during the last 30 days.
    active = select(XpEvent.user_id).where(
        XpEvent.created_at >= func.now() - timedelta(days=30),
        XpEvent.event_type != "achievement",
    ).distinct().subquery()
    active_count = await session.scalar(select(func.count()).select_from(active))
    rarity = {}
    if active_count >= 10:
        rows = await session.execute(
            select(UserAchievement.code, func.count(func.distinct(UserAchievement.user_id)))
            .join(active, active.c.user_id == UserAchievement.user_id)
            .group_by(UserAchievement.code)
        )
        rarity = dict(rows.all())
    for item in items:
        rarity_code = f'{item["code"]}:{item["stage"]}' if item.get("stage", 0) > 0 else item["code"]
        item["holder_percent"] = round(100 * rarity.get(rarity_code, 0) / active_count, 1) if active_count >= 10 and item["unlocked_at"] else None
        item["featured"] = item["code"] in user.showcase
        item["pinned"] = item["code"] == user.pinned_badge
        item["title_selected"] = item["code"] == user.selected_title
    await session.commit()
    return {"items": items, "new": new,
            "freezes": user.streak_freezes}


@router.post("/achievements/seen")
async def achievements_seen(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    for a in await session.scalars(select(UserAchievement).where(UserAchievement.user_id == user.id, UserAchievement.seen.is_(False))):
        a.seen = True
    await session.commit()
    return {"ok": True}

class ShowcaseSettings(BaseModel):
    showcase: list[str] = Field(max_length=3)
    pinned: str | None = None


@router.put("/achievements/showcase")
async def update_showcase(body: ShowcaseSettings, tg: dict = Depends(telegram_user),
                          session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    owned = {key.split(":")[0] for key in await session.scalars(
        select(UserAchievement.code).where(UserAchievement.user_id == user.id))}
    selected = set(body.showcase)
    if len(selected) != len(body.showcase) or not selected <= owned or (body.pinned is not None and body.pinned not in owned):
        raise HTTPException(400, "Выбери полученные награды без повторов")
    user.showcase = body.showcase
    user.pinned_badge = body.pinned
    await session.commit()
    return {"ok": True}


class TitleSettings(BaseModel):
    code: str | None = None


@router.put("/achievements/title")
async def update_title(body: TitleSettings, tg: dict = Depends(telegram_user),
                       session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    if body.code is not None:
        owned = await session.scalar(select(UserAchievement.code).where(
            UserAchievement.user_id == user.id,
            (UserAchievement.code == body.code) | (UserAchievement.code == f"{body.code}:1"),
        ).limit(1))
        if not owned:
            raise HTTPException(400, "Сначала получи достижение")
    user.selected_title = body.code
    await session.commit()
    return {"ok": True}


@router.get("/strength")
async def strength(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Level of the main barbell lifts the user does: the best estimated 1RM of the last half-year against strength
    standards for the same sex and bodyweight (backend.core.strength). Empty without sex and weight in the profile."""
    from backend.core.strength import LIFTS, level

    user = await get_or_create_user(tg, session)
    profile = await session.get(Profile, user.id)
    if profile is None or profile.sex not in ("male", "female"):
        return []
    bodyweight = await session.scalar(select(BodyMeasurement.weight_kg).where(
        BodyMeasurement.user_id == user.id, BodyMeasurement.weight_kg.is_not(None))
        .order_by(BodyMeasurement.measured_on.desc()).limit(1)) or profile.weight_kg
    lift_of = {sid: lift for lift, (ids, _) in LIFTS.items() for sid in ids}
    rows = await session.execute(
        select(Exercise.id, Exercise.source_id, WorkoutSet.weight_kg, WorkoutSet.reps)
        .join(WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id).join(Exercise, Exercise.id == WorkoutSet.exercise_id)
        .where(WorkoutLog.user_id == user.id, Exercise.source_id.in_(lift_of), WorkoutSet.weight_kg > 0,
               WorkoutSet.reps.between(1, 10), WorkoutLog.started_at >= local_start(clock.today() - timedelta(days=183))))
    best: dict[str, tuple[float, int]] = {}
    for ex_id, sid, kg, reps in rows:
        one_rm = kg if reps == 1 else kg * (1 + reps / 30)  # Epley; up to 10 reps, beyond that it drifts
        if one_rm > best.get(lift_of[sid], (0, 0))[0]:
            best[lift_of[sid]] = (one_rm, ex_id)
    return [{"lift": lift, "title": LIFTS[lift][1], "exercise_id": ex_id, "one_rm": round(one_rm, 1), "bodyweight": round(bodyweight, 1),
             **level(lift, profile.sex, bodyweight, one_rm)} for lift, (one_rm, ex_id) in best.items()]
