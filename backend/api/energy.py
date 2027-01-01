"""Estimated energy balance from optional self-declared complete diary days; never automatic target writes."""
from datetime import date, timedelta
from math import isfinite

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from backend.api.deps import get_or_create_user, telegram_user
from backend.core import clock
from backend.core.weight_goal import set_weight_goal
from backend.core.nutrition import MIN_CALORIES, OLD_GOALS, daily_targets, goal_calories, maintenance
from backend.database.db import AsyncSession, get_session
from backend.database import economy as economy_v2
from backend.database.models import BodyMeasurement, Profile, User
from backend.database.food_diary_review import FoodDiaryReview, NutritionReviewSetting, reviews

router = APIRouter(prefix="/api")
KCAL_PER_KG = 7700
WINDOW = 28  # days looked at
NEED_DAYS = 10  # fully logged days
NEED_WEIGHINS = 3
REVIEW_DAYS = 18
REVIEW_WEIGHINS = 4
FULL_DAY = 800  # kcal: a day with less was probably not logged completely
LOSS = ("weight_loss", "fat_loss")
GAIN = ("muscle_gain", "mass_gain")


def slope(points: list[tuple[float, float]]) -> float:
    """Least-squares trend: kg per day. Steadier than first-vs-last weigh-in (water, salt, timing)."""
    n = len(points)
    mx, my = sum(x for x, _ in points) / n, sum(y for _, y in points) / n
    den = sum((x - mx) ** 2 for x, _ in points)
    return sum((x - mx) * (y - my) for x, y in points) / den if den else 0.0


def estimate(intakes: list[float], weighins: list[tuple[int, float]]) -> dict | None:
    """intakes: kcal of fully logged days; weighins: (day number, kg). None until there's enough data."""
    if len(intakes) < NEED_DAYS or len(weighins) < NEED_WEIGHINS or weighins[-1][0] - weighins[0][0] < NEED_DAYS:
        return None
    per_day = slope(weighins)
    intake = sum(intakes) / len(intakes)
    tdee = intake - per_day * KCAL_PER_KG
    if not 1000 <= tdee <= 6000:  # gaps in the diary or a scale error; don't show nonsense
        return None
    return {"tdee": round(tdee / 10) * 10, "intake": round(intake), "kg_per_week": round(per_day * 7, 2)}


def suggestion(tdee: int, goal: str, sex: str, weight_kg: float) -> int:
    """A norm from the real expenditure: the goal's weekly rate (% of body weight), as the formula norm does."""
    kcal = goal_calories(tdee, weight_kg, OLD_GOALS.get(goal, goal))
    return round(max(kcal, MIN_CALORIES[sex]) / 10) * 10


async def measure(session, user, profile):
    """Separate a calculation from readiness to recommend; completeness is self-report only."""
    today = clock.today()
    since, until = today - timedelta(days=WINDOW - 1), today - timedelta(days=1)
    diary = await reviews(session, user.id, since, until)
    weights = [(m.measured_on, m.weight_kg) for m in await session.scalars(select(BodyMeasurement).where(
        BodyMeasurement.user_id == user.id, BodyMeasurement.measured_on.between(since, until),
        BodyMeasurement.weight_kg.is_not(None)).order_by(BodyMeasurement.measured_on))
        if isfinite(m.weight_kg) and 30 <= m.weight_kg <= 300]
    return assess_review(today, diary, weights, profile)


def assess_review(today, diary, weights, profile):
    """Pure evidence assessment shared with deterministic longitudinal simulation."""
    since = today - timedelta(days=WINDOW - 1)
    confirmed = [(d, v["kcal"]) for d, v in diary.items() if v["complete"]]
    logged = [v["kcal"] for v in diary.values() if v["kcal"] is not None and v["kcal"] >= FULL_DAY]
    points = [((d - since).days, kg) for d, kg in weights]
    f = maintenance(profile.sex, profile.birth_year, profile.height_cm, profile.weight_kg, profile.activity)
    enough = (len(confirmed) >= REVIEW_DAYS and sum(d < today - timedelta(days=14) for d, _ in confirmed) >= 5
              and sum(d >= today - timedelta(days=14) for d, _ in confirmed) >= 8
              and len(points) >= REVIEW_WEIGHINS and points[-1][0] - points[0][0] >= 14
              and (today - weights[-1][0]).days <= 7)
    est = estimate([v for _, v in confirmed] if enough else logged, points)
    quality = "usable_for_review" if enough and est else "logged_only" if est else "insufficient"
    note = {
        "usable_for_review": "Оценка по подтверждённым дням и динамике веса, не измерение расхода. Возможны ошибки дневника и колебания воды.",
        "logged_only": "Расчёт по записанной еде может быть занижен. Не предлагаю менять норму без подтверждённых полных дней.",
        "insufficient": "Пока мало сопоставимых записей и взвешиваний. Норма остаётся прежней.",
    }[quality]
    if (today.year - profile.birth_year < 19 or profile.weight_kg/(profile.height_cm/100)**2 < 18.5
        or (OLD_GOALS.get(profile.goal, profile.goal) in LOSS and profile.target_weight_kg is not None
            and profile.target_weight_kg/(profile.height_cm/100)**2 < 18.5)
        or enough and (not est or any(v < max(FULL_DAY, .60*f) or v > 1.80*f for _, v in confirmed)
                   or not .70*f <= est["tdee"] <= 1.30*f
                   or abs(est["kg_per_week"]) > .01*profile.weight_kg)):
        quality = "out_of_range"
        note = "Данные выходят за рамки осторожного расчёта. Не меняю норму; проверь записи и при необходимости обсуди питание со специалистом."
        est = None
    return est, points, len(confirmed), quality, note


def formula_norm(profile):
    return daily_targets(profile.sex, profile.birth_year, profile.height_cm, profile.weight_kg, profile.activity, profile.goal)["calories"]


AUTO_EVERY = timedelta(days=7)
AUTO_STEP = 200
AUTO_MIN_CHANGE = 50


def proposal(profile, est, quality, opt=None, today=None):
    if not est or quality != "usable_for_review" or (opt and opt.last_applied_at and (today or clock.today())-opt.last_applied_at < AUTO_EVERY):
        return None
    old = profile.kcal_override or formula_norm(profile)
    target = suggestion(est["tdee"], profile.goal, profile.sex, profile.weight_kg)
    new = max(old - AUTO_STEP, min(old + AUTO_STEP, round(target / 10) * 10))
    if not MIN_CALORIES[profile.sex] <= new <= 6000 or abs(new-old) < AUTO_MIN_CHANGE:
        return None
    return new


async def setting(session, user_id, lock=False):
    if lock:
        await session.execute(select(User.id).where(User.id == user_id).with_for_update())
    return await session.get(NutritionReviewSetting, user_id, populate_existing=lock)


async def recalc(session, user, profile):
    """Weekly optional proposal only; never writes a calorie norm."""
    opt = await setting(session, user.id, True)
    today = clock.today()
    if not opt or not opt.enabled or (opt.last_proposed_at and today - opt.last_proposed_at < AUTO_EVERY):
        return None
    profile = await session.get(Profile, user.id, populate_existing=True)
    if profile is None:
        return None
    est, _, _, quality, _ = await measure(session, user, profile)
    new = proposal(profile, est, quality, opt)
    if new is None:
        return None
    opt.last_proposed_at = today
    old = profile.kcal_override or formula_norm(profile)
    await session.commit()
    return {"old": old, "new": new, **est}


def recalc_text(r):
    return (f"📊 Есть предложение обновить норму: {r['old']} → {r['new']} ккал. "
            f"Расчёт по дневнику и весу приблизительный. Текущая норма не менялась. "
            "Посмотри предложение в приложении и реши, нужно ли его принять.")


def validate_day(day):
    if not clock.today() - timedelta(days=90) <= day <= clock.today():
        raise HTTPException(422, "Выбери день не старше 90 дней и не в будущем")


@router.get("/food-day/review")
async def get_review(day: date, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    validate_day(day)
    r = (await reviews(session, user.id, day, day))[day]
    return {k: r[k] for k in ("day", "complete", "eligible", "num_entries")}


class ReviewBody(BaseModel):
    day: date
    complete: bool


@router.put("/food-day/review")
async def put_review(body: ReviewBody, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    validate_day(body.day)
    await setting(session, user.id, True)
    r = (await reviews(session, user.id, body.day, body.day))[body.day]
    old = await session.get(FoodDiaryReview, (user.id, body.day))
    if body.complete:
        if not r["eligible"]:
            raise HTTPException(422, "Нет пригодных записей для подтверждения")
        if old:
            old.fingerprint, old.confirmed_at = r["digest"], clock.now()
            old.starts_at, old.ends_at = clock.local_start(body.day), clock.local_start(body.day + timedelta(days=1))
        else:
            session.add(FoodDiaryReview(user_id=user.id, day=body.day, fingerprint=r["digest"], confirmed_at=clock.now(),
                                        starts_at=clock.local_start(body.day), ends_at=clock.local_start(body.day + timedelta(days=1))))
    elif old:
        await session.delete(old)
    await session.commit()
    r = (await reviews(session, user.id, body.day, body.day))[body.day]
    return {k: r[k] for k in ("day", "complete", "eligible", "num_entries")}


@router.get("/insights/energy")
async def energy(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    profile = await session.get(Profile, user.id)
    if profile is None:
        raise HTTPException(404, "Сначала заполни анкету")
    est, weights, logged, quality, note = await measure(session, user, profile)
    opt = await setting(session, user.id)
    enabled = bool(opt and opt.enabled)
    out = {"ready": est is not None, "formula": maintenance(profile.sex, profile.birth_year, profile.height_cm, profile.weight_kg, profile.activity),
           "days_logged": logged, "weighins": len(weights), "need_days": REVIEW_DAYS, "need_weighins": REVIEW_WEIGHINS,
           "target_weight_kg": profile.target_weight_kg, "kcal_override": profile.kcal_override,
           "goal": OLD_GOALS.get(profile.goal, profile.goal), "kcal_auto": enabled,
           "kcal_auto_at": opt.last_proposed_at.isoformat() if opt and opt.last_proposed_at else None,
           "quality": quality, "note": note, "auto_ready": quality == "usable_for_review"}
    out.update(await plateau(session, user, profile))
    if est:
        out.update(est, weight=weights[-1][1])
    new = proposal(profile, est, quality, opt) if enabled else None
    if new is not None:
        out["suggest"] = new
    return out


async def plateau(session, user, profile):
    if profile is None:
        return {"plateau": False}
    goal = OLD_GOALS.get(profile.goal, profile.goal)
    if goal not in LOSS + GAIN:
        return {"plateau": False}
    today = clock.today()
    since = today - timedelta(days=13)
    points = [((m.measured_on - since).days, m.weight_kg) for m in await session.scalars(
        select(BodyMeasurement).where(BodyMeasurement.user_id == user.id, BodyMeasurement.measured_on.between(since, today),
                                      BodyMeasurement.weight_kg.is_not(None)).order_by(BodyMeasurement.measured_on))
        if isfinite(m.weight_kg) and 30 <= m.weight_kg <= 300]
    if len(points) < 3 or points[-1][0] - points[0][0] < 7 or abs(slope(points)*14) > .25:
        return {"plateau": False}
    return {"plateau": True, "plateau_tips": ["Вес за последние две недели менялся мало. Причина может быть не связана с калориями.",
            "Проверь полноту дневника, условия взвешивания и изменения нагрузки. Не нужно снижать питание из-за одного короткого периода.",
            "Если захочешь, включи предложения о пересчёте после достаточного количества подтверждённых дней."], "plateau_kcal": None}


class Override(BaseModel):
    kcal: int | None = Field(default=None, ge=1000, le=6000)


@router.post("/insights/energy/apply")
async def apply(body: Override, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    opt = await setting(session, user.id, True)
    profile = await session.get(Profile, user.id, populate_existing=True)
    if profile is None:
        raise HTTPException(404, "Сначала заполни анкету")
    if body.kcal is not None:
        est, _, _, quality, _ = await measure(session, user, profile)
        if not opt or not opt.enabled or body.kcal != proposal(profile, est, quality, opt):
            raise HTTPException(422, "Предложение недоступно или изменилось. Обнови расчёт.")
        opt.last_applied_at = clock.today()
    else:
        if opt:
            opt.enabled = False
        profile.kcal_auto = False
    profile.kcal_override = body.kcal
    await session.commit()
    return {"kcal_override": profile.kcal_override, "kcal_auto": bool(opt and opt.enabled)}


class Auto(BaseModel):
    on: bool


@router.post("/insights/energy/auto")
async def set_auto(body: Auto, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    opt = await setting(session, user.id, True)
    profile = await session.get(Profile, user.id)
    if profile is None:
        raise HTTPException(404, "Сначала заполни анкету")
    if opt:
        opt.enabled = body.on
    else:
        session.add(NutritionReviewSetting(user_id=user.id, enabled=body.on))
    # The legacy flag meant permission to write a target automatically. Never grant it from the new opt-in.
    profile.kcal_auto = False
    await session.commit()
    return {"kcal_auto": body.on}


class TargetWeight(BaseModel):
    target_weight_kg: float | None = Field(default=None, ge=30, le=300)


@router.post("/profile/target-weight")
async def target_weight(body: TargetWeight, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await economy_v2.lock_owner(session,user.id)
    profile = await session.get(Profile, user.id)
    if profile is None:
        raise HTTPException(404, "Сначала заполни анкету")
    set_weight_goal(profile, body.target_weight_kg, profile.weight_kg)
    await session.commit()
    return {"target_weight_kg": profile.target_weight_kg}
