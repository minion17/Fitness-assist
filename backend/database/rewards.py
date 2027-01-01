from datetime import date, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert

from backend.database import economy as economy_v2
from backend.database.food_history import nutrient_col
from backend.core.gamification import (BOOST, BOOST_HOURS, BOOST_MAX_BONUS, CAPS, EVOLUTIONS, NOT_BOOSTED,
                                       level_progress, xp_for_rule, MIN_WORKOUT_SETS, MIN_WORKOUT_MINUTES)
from backend.database.db import AsyncSession
from backend.database.models import User, UserAchievement, XpEvent, WorkoutLog, WorkoutSet


async def award_xp(session: AsyncSession, user_id: int, event_type: str, event_key: str, *, commit: bool = True) -> int:
    """Award XP once per (user, event_key). Returns XP granted (0 if already awarded).

    event_key identifies the source event, e.g. "meal:123" or "workout:2026-10-28".
    The unique constraint makes this safe under retries and concurrent requests.
    """
    # Caps, booster budget and insertion must observe the same serialized
    # owner history. An FK insertion before this lock can also invert the
    # order with food/day-review transactions.
    async def no_award():
        if commit: await session.commit()
        return 0
    if not await economy_v2.lock_owner(session,user_id):return await no_award()
    if await economy_v2.managed(session,user_id):return await no_award()
    amount = xp_for_rule(event_type)
    for most, hours in CAPS.get(event_type, ()):
        if await session.scalar(select(func.count()).where(XpEvent.user_id == user_id, XpEvent.event_type == event_type,
                                                           XpEvent.created_at > func.now() - timedelta(hours=hours))) >= most:
            return await no_award()
    inserted = await session.scalar(
        insert(XpEvent)
        .values(user_id=user_id, event_type=event_type, event_key=event_key, xp=amount)
        .on_conflict_do_nothing(index_elements=["user_id", "event_key"])
        .returning(XpEvent.id)
    )
    if inserted is None:
        return await no_award()
    boost_until = event_type not in NOT_BOOSTED and await session.scalar(
        select(User.boost_until).where(User.id == user_id, User.boost_until > func.now()))
    if boost_until:  # the duel boost: its own "boost_bonus" rows, BOOST_MAX_BONUS in all per boost
        given = await session.scalar(select(func.coalesce(func.sum(XpEvent.xp), 0)).where(
            XpEvent.user_id == user_id, XpEvent.event_type == "boost_bonus", XpEvent.created_at > boost_until - timedelta(hours=BOOST_HOURS)))
        bonus = min(round(amount * (BOOST - 1)), BOOST_MAX_BONUS - given)
        if bonus > 0:
            session.add(XpEvent(user_id=user_id, event_type="boost_bonus", event_key=f"boost:{event_key}", xp=bonus))
            amount += bonus
    new_xp = await session.scalar(
        update(User).where(User.id == user_id).values(xp=User.xp + amount).returning(User.xp)
    )
    await session.execute(update(User).where(User.id == user_id).values(level=level_progress(new_xp)["level"]))
    if commit:
        await session.commit()
    return amount


async def revoke_xp(session: AsyncSession, user_id: int, event_key: str, *, commit: bool = True) -> int:
    """Take back an award whose reason is gone (the meal deleted, the water undone): log-and-delete must not pay.
    Returns the XP taken back (0 if there was none)."""
    from sqlalchemy import delete
    if not await economy_v2.lock_owner(session,user_id) or await economy_v2.managed(session,user_id):
        if commit: await session.commit()
        return 0

    xp = sum(await session.scalars(delete(XpEvent).where(XpEvent.user_id == user_id, XpEvent.event_key.in_((event_key, f"boost:{event_key}")))
                                   .returning(XpEvent.xp)))
    if xp:
        new_xp = await session.scalar(update(User).where(User.id == user_id).values(xp=func.greatest(0, User.xp - xp)).returning(User.xp))
        await session.execute(update(User).where(User.id == user_id).values(level=level_progress(new_xp)["level"]))
    if commit:
        await session.commit()
    return xp or 0


MIN_MEAL_KCAL = 50  # a meal worth XP: not "1 g of cucumber"


async def settle_meal_xp(session: AsyncSession, user_id: int, day, meal_type: str, *, commit: bool = True) -> int:
    """XP for a meal follows what's in it: awarded once it has MIN_MEAL_KCAL (today or yesterday — a forgotten dinner
    counts, older back-fills don't), taken back if it's emptied. Call after any add / delete / move / edit."""
    # Same owner-first order as diary review and every food mutation, also for legacy XP.
    # A mutation caller must lock_owner BEFORE adding/flushing FoodLog or taking
    # any request/row lock: its FK key-share and review trigger otherwise invert
    # lock order. This reentrant lock also protects standalone settlement.
    await economy_v2.lock_owner(session,user_id)
    if await economy_v2.managed(session,user_id):
        await economy_v2.nutrition(session,user_id)
        if commit: await session.commit()
        return 0
    from datetime import timedelta

    from backend.core import clock
    from backend.database.models import FoodLog, Product

    # A row and its reward may be committed together. Distinct in-flight writes
    # must not each calculate from only their own uncommitted row; under PostgreSQL
    # READ COMMITTED, a fresh SELECT after this lock sees the predecessor's commit.
    # One lock per user (not per meal) also avoids opposite lock ordering on moves.
    # It is separate from row/request locks and held until the caller commits.
    await session.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(
        f"nextly-meal-xp:{user_id}", 0))))
    key = f"meal:{day}:{meal_type}"
    start = clock.local_start(day)
    kcal = await session.scalar(select(func.coalesce(func.sum(FoodLog.amount_g * nutrient_col("kcal") / 100), 0))
                                .join(Product, Product.id == FoodLog.product_id)
                                .where(FoodLog.user_id == user_id, FoodLog.meal_type == meal_type,
                                       FoodLog.logged_at >= start, FoodLog.logged_at < start + timedelta(days=1)))
    if kcal >= MIN_MEAL_KCAL and day >= clock.today() - timedelta(days=1):
        return await award_xp(session, user_id, "meal_logged", key, commit=commit)
    if kcal < MIN_MEAL_KCAL:
        await revoke_xp(session, user_id, key, commit=commit)
    return 0


async def evolution_count(session: AsyncSession, user_id: int, code: str, source: str) -> tuple[int,bool]:
    """Legacy earned history plus distinct, actually qualifying preview days.
    Neither rest alone nor a repeated/reversed claim counts as a workout/water day.
    A migration on an already-earned day must not count that day twice.
    """
    legacy=list(await session.execute(select(XpEvent.event_key,XpEvent.created_at).where(
        XpEvent.user_id==user_id,XpEvent.event_type==source)))
    managed=await economy_v2.managed(session,user_id)
    account=await session.get(economy_v2.RewardAccount,user_id) if managed else None
    domain={"like_water":"water","iron_will":"movement","food_habits":"nutrition"}.get(code)
    if not account or not domain:return len(legacy),managed
    earned=set(await session.scalars(select(economy_v2.RewardClaim.day).where(
        economy_v2.RewardClaim.user_id==user_id,economy_v2.RewardClaim.currency=="xp",
        economy_v2.RewardClaim.active.is_(True),economy_v2.RewardClaim.key.like(f"xp:{domain}:%"))))
    legacy_days=set()
    for key,created in legacy:
        if domain in ("water","nutrition"):
            try:legacy_days.add(date.fromisoformat(key.rsplit(":",1)[1]));continue
            except (ValueError,IndexError):pass
        legacy_days.add(economy_v2.day_at(account,created))
    if domain=="movement":
        # A movement claim can also be deliberate recovery. Count only days
        # with a real completed workout (same qualifying minimums as XP).
        day=func.date(func.timezone(account.tz,WorkoutLog.completed_at))
        real=select(day.label("day")).join(WorkoutSet,WorkoutSet.workout_log_id==WorkoutLog.id).where(
            WorkoutLog.user_id==user_id,WorkoutLog.completed_at.is_not(None),
            WorkoutLog.completed_at-WorkoutLog.started_at>=timedelta(minutes=MIN_WORKOUT_MINUTES)
        ).group_by(WorkoutLog.id,day).having(func.count(WorkoutSet.id)>=MIN_WORKOUT_SETS).subquery()
        workout_days=set(await session.scalars(select(real.c.day).distinct()))
        earned &= workout_days
    return len(legacy)+len(earned-legacy_days),managed

async def sync_evolution(session: AsyncSession, user_id: int, code: str) -> dict:
    title, source, thresholds, hint, icon = EVOLUTIONS[code]
    await session.scalar(select(User.id).where(User.id == user_id).with_for_update())
    count,managed = await evolution_count(session,user_id,code,source)
    stage = sum(count >= target for target in thresholds)
    if managed:
        # Keep historical collection rights even if an underlying claim is
        # corrected. Progress remains the actual active evidence, not a gift.
        badges=list(await session.scalars(select(UserAchievement.code).where(
            UserAchievement.user_id==user_id,UserAchievement.code.like(f"{code}:%"))))
        previous=max((int(key.rsplit(":",1)[1]) for key in badges if key.rsplit(":",1)[1].isdigit()),default=0)
        stage=max(stage,min(previous,len(thresholds)))
        if code=="food_habits":hint="Дни, когда отмечен заполненный дневник питания"
    quotes = {"iron_will": "Каждая тренировка — шаг вперёд.", "like_water": "Маленькие привычки складываются в большой результат.", "personal_best": "Сравнивай себя только с собой вчерашним.", "food_habits": "Постоянство важнее идеального дня."}
    newest = None
    unseen = False
    for number in range(1, stage + 1):
        key = f"{code}:{number}"
        row = await session.scalar(insert(UserAchievement).values(user_id=user_id, code=key)
                                   .on_conflict_do_nothing().returning(UserAchievement.code))
        if row:
            await award_xp(session, user_id, "achievement", f"achievement:{key}", commit=False)
        badge = await session.get(UserAchievement, (user_id, key))
        newest = badge.unlocked_at.isoformat()
        unseen = unseen or not badge.seen
    return {"code": code, "title": title, "hint": hint, "icon": icon, "stage": stage,
            "target": thresholds[min(stage, len(thresholds)-1)], "progress": count,
            "unlocked_at": newest, "unseen": unseen, "quote": quotes[code], "stage_xp": 0 if managed else xp_for_rule("achievement")}
