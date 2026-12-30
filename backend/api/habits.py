"""Habits: the user's own daily checks (sleep, steps, no sweets, vitamins). A ticked habit keeps the streak going.

No XP per tick: completion of all active habits earns one bounded daily reward.
"""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert

from backend.api.deps import get_or_create_user, telegram_user
from backend.database import economy as economy_v2
from backend.core import clock
from backend.core.gamification import xp_for_rule
from backend.database.db import AsyncSession, get_session
from backend.database.models import Habit, HabitCheck, User, XpEvent
from backend.database.habit_activity import HabitActivityEvent
from backend.database.rewards import award_xp, revoke_xp

router = APIRouter(prefix="/api")
MAX_HABITS = 8


def run(days: set[date], today: date) -> int:
    """Days in a row ending today (or yesterday, while today isn't ticked yet)."""
    d = today if today in days else today - timedelta(days=1)
    n = 0
    while d in days:
        n += 1
        d -= timedelta(days=1)
    return n


async def lock_habits(session: AsyncSession, user: User) -> None:
    # Serialize lifecycle changes and initial observation of legacy habits.
    await session.scalar(select(User.id).where(User.id == user.id).with_for_update())


async def record_activity(session: AsyncSession, habit_id: int, active: bool, today: date) -> None:
    event = insert(HabitActivityEvent).values(habit_id=habit_id, day=today, active=active)
    await session.execute(event.on_conflict_do_update(index_elements=[HabitActivityEvent.habit_id, HabitActivityEvent.day], set_={"active": active}))


async def baseline_active_habits(session: AsyncSession, habits: list[Habit], today: date) -> None:
    """No guessed backfill: an observed active legacy habit gets its first event today.

    Call under the per-user row lock. No baseline is created for archived habits,
    because we don't know when they left the schedule.
    """
    ids = [h.id for h in habits if not h.archived]
    if not ids:
        return
    known = set(await session.scalars(select(HabitActivityEvent.habit_id).where(HabitActivityEvent.habit_id.in_(ids)).distinct()))
    for hid in ids:
        if hid not in known:
            await session.execute(insert(HabitActivityEvent).values(habit_id=hid, day=today, active=True).on_conflict_do_nothing())


def eligible_days(events: dict[date, bool], checks: set[date], since: date, today: date) -> set[date]:
    """Score past days only, from first known event onward. An archive day
    is not a missed day: if it was checked, it is credited; otherwise excluded.
    Inactive days and unknown earlier dates are never denominator entries.
    """
    active = None
    for day in sorted(events):
        if day >= since:
            break
        active = events[day]
    eligible = set()
    day = since
    while day < today:
        if day in events:
            active = events[day]
        if active is True or (day in events and events[day] is False and day in checks):
            eligible.add(day)
        day += timedelta(days=1)
    return eligible


HABIT_REWARD = "daily_habits_goal"


def reward_key(day: date) -> str:
    return f"habits-goal:{day}"


async def reward_xp(session: AsyncSession, user_id: int, day: date) -> int:
    if await economy_v2.managed(session,user_id):
        c=await session.get(economy_v2.RewardClaim,(user_id,f"xp:habits:{day}"))
        return c.amount if c and c.active else 0
    return await session.scalar(select(XpEvent.xp).where(XpEvent.user_id == user_id,
                                  XpEvent.event_key == reward_key(day))) or 0


async def settle_habits(session: AsyncSession, user_id: int, day: date, *, allow_award: bool = False) -> tuple[int, int]:
    """Under the user's row lock. Changes to the schedule may revoke, never earn."""
    await session.flush()
    if await economy_v2.managed(session,user_id):return await economy_v2.habits(session,user_id,day,allow_award)
    active = set(await session.scalars(select(Habit.id).where(Habit.user_id == user_id, Habit.archived.is_(False))))
    checked = set(await session.scalars(select(HabitCheck.habit_id).where(HabitCheck.user_id == user_id, HabitCheck.day == day)))
    if not active or not active.issubset(checked):
        return 0, await revoke_xp(session, user_id, reward_key(day), commit=False)
    if allow_award:
        return await award_xp(session, user_id, HABIT_REWARD, reward_key(day), commit=False), 0
    return 0, 0


async def set_habit_check(session: AsyncSession, user_id: int, habit_id: int, day: date, done: bool, *, current: bool, award_eligible: bool = True) -> tuple[int, int]:
    """A state change and its XP ledger are committed atomically, on both chat and app paths."""
    if done:
        changed = await session.scalar(insert(HabitCheck).values(habit_id=habit_id, day=day, user_id=user_id)
                                       .on_conflict_do_nothing().returning(HabitCheck.habit_id))
    else:
        changed = await session.scalar(delete(HabitCheck).where(HabitCheck.habit_id == habit_id,
                    HabitCheck.user_id == user_id, HabitCheck.day == day).returning(HabitCheck.habit_id))
    if await economy_v2.managed(session,user_id):
        return await settle_habits(session,user_id,day,allow_award=award_eligible and done and changed is not None)
    if current:
        return await settle_habits(session, user_id, day, allow_award=award_eligible and done and changed is not None)
    # Yesterday's check can still be corrected, but its schedule cannot be inferred
    # from today's active list; don't grant a retrospective reward.
    if not done and changed is not None:
        return 0, await revoke_xp(session, user_id, reward_key(day), commit=False)
    return 0, 0


async def habit_list(session: AsyncSession, user: User, *, with_xp: bool = False, receipt: tuple[int, int] = (0, 0)) -> list[dict] | dict:
    today = clock.today()
    await lock_habits(session, user)
    habits = list(await session.scalars(select(Habit).where(Habit.user_id == user.id, Habit.archived.is_(False)).order_by(Habit.id)))
    await baseline_active_habits(session, habits, today)
    checks: dict[int, set[date]] = {}
    # shortcut: a habit's streak looks back a year at most
    for hid, d in await session.execute(select(HabitCheck.habit_id, HabitCheck.day).where(
            HabitCheck.user_id == user.id, HabitCheck.day >= today - timedelta(days=365))):
        checks.setdefault(hid, set()).add(d)
    result = [{"id": h.id, "title": h.title, "emoji": h.emoji, "done": today in checks.get(h.id, ()),
               "streak": run(checks.get(h.id, set()), today), "remind_at": h.remind_at} for h in habits]
    if with_xp:
        result = {"habits": result, "xp_awarded": receipt[0], "xp_revoked": receipt[1],
                  "reward_xp": await reward_xp(session, user.id, today), "target_xp": 15 if await economy_v2.managed(session,user.id) else xp_for_rule(HABIT_REWARD)}
    await session.commit()
    return result


@router.get("/habits")
async def list_habits(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session), with_xp: bool = False):
    return await habit_list(session, await get_or_create_user(tg, session), with_xp=with_xp)


@router.get("/habits/history")
async def habit_history(days: int = 30, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """A user's recorded check marks, including archived habits within this period.

    Percentages are calculated only for completed calendar days since activity was
    actually tracked. Older check marks are displayed but never retroactively
    interpreted as a schedule.
    """
    if not 1 <= days <= 366:
        raise HTTPException(422, "Период: от 1 до 366 дней")
    user = await get_or_create_user(tg, session)
    today = clock.today()
    since = today - timedelta(days=days - 1)
    dates = [(since + timedelta(days=i)).isoformat() for i in range(days)]
    await lock_habits(session, user)
    habits = list(await session.scalars(select(Habit).where(Habit.user_id == user.id).order_by(Habit.archived, Habit.id)))
    await baseline_active_habits(session, habits, today)
    events: dict[int, dict[date, bool]] = {}
    for hid, day, is_active in await session.execute(select(HabitActivityEvent.habit_id, HabitActivityEvent.day, HabitActivityEvent.active)
            .join(Habit, Habit.id == HabitActivityEvent.habit_id).where(Habit.user_id == user.id, HabitActivityEvent.day <= today)):
        events.setdefault(hid, {})[day] = is_active
    # One set of dates per habit, matching the existing one-year streak horizon.
    checks: dict[int, set[date]] = {}
    for hid, d in await session.execute(select(HabitCheck.habit_id, HabitCheck.day).where(
            HabitCheck.user_id == user.id, HabitCheck.day >= today - timedelta(days=365), HabitCheck.day <= today)):
        checks.setdefault(hid, set()).add(d)
    rows = []
    active = [h for h in habits if not h.archived]
    overall_eligible, overall_done = 0, 0
    overall_dates: set[date] = set()
    for h in habits:
        all_checks = checks.get(h.id, set())
        period_checks = sorted(d.isoformat() for d in all_checks if d >= since)
        known_events = events.get(h.id, {})
        eligible = eligible_days(known_events, all_checks, since, today)
        completed = len(eligible & all_checks)
        if h.archived and not period_checks and not eligible:
            continue
        overall_dates.update(eligible)
        overall_eligible += len(eligible)
        overall_done += completed
        rows.append({"id": h.id, "title": h.title, "emoji": h.emoji, "archived": h.archived,
                     "checked_dates": period_checks, "streak": None if h.archived else run(all_checks, today),
                     "known_from": min(known_events).isoformat() if known_events else None,
                     "eligible_dates": sorted(d.isoformat() for d in eligible), "eligible": len(eligible),
                     "completed": completed, "percent": round(100 * completed / len(eligible)) if eligible else None})
    result = {"dates": dates, "habits": rows, "today_total": len(active),
              "today_done": sum(today in checks.get(h.id, set()) for h in active),
              "eligible": overall_eligible, "completed": overall_done, "eligible_calendar_days": len(overall_dates),
              "percent": round(100 * overall_done / overall_eligible) if overall_eligible else None}
    await session.commit()
    return result



class HabitIn(BaseModel):
    title: str = Field(min_length=1, max_length=40)
    emoji: str = Field(default="✅", max_length=8)

    @field_validator("title")
    @classmethod
    def strip(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("empty")
        return v.strip()


@router.post("/habits")
async def add_habit(body: HabitIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session), with_xp: bool = False):
    user = await get_or_create_user(tg, session)
    # Same behavior on C and Unicode DB collations; serialise creation per user.
    await lock_habits(session, user)
    titles=(await session.scalars(select(Habit.title).where(Habit.user_id==user.id,Habit.archived.is_(False)))).all()
    if len(titles) >= MAX_HABITS:
        raise HTTPException(409, f"Не больше {MAX_HABITS} привычек — убери одну, чтобы добавить новую")
    if any(title.casefold()==body.title.casefold() for title in titles):
        raise HTTPException(409, "Такая привычка уже есть")
    habit = Habit(user_id=user.id, title=body.title, emoji=body.emoji.strip() or "✅")
    session.add(habit)
    await session.flush()
    await record_activity(session, habit.id, True, clock.today())
    receipt = await settle_habits(session, user.id, clock.today())
    return await habit_list(session, user, with_xp=with_xp, receipt=receipt)


async def own(session: AsyncSession, habit_id: int, user: User) -> Habit:
    h = await session.get(Habit, habit_id)
    if h is None or h.user_id != user.id or h.archived:
        raise HTTPException(404, "Привычка не найдена")
    return h


@router.delete("/habits/{habit_id}")
async def remove_habit(habit_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session), with_xp: bool = False):
    user = await get_or_create_user(tg, session)
    await lock_habits(session, user)
    (await own(session, habit_id, user)).archived = True
    await record_activity(session, habit_id, False, clock.today())
    receipt = await settle_habits(session, user.id, clock.today())
    return await habit_list(session, user, with_xp=with_xp, receipt=receipt)


@router.post("/habits/{habit_id}/restore")
async def restore_habit(habit_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session), with_xp: bool = False):
    """"Вернуть" right after removing: the habit comes back with its checks and streak."""
    user = await get_or_create_user(tg, session)
    await lock_habits(session, user)
    h = await session.get(Habit, habit_id)
    if h is None or h.user_id != user.id:
        raise HTTPException(404, "Привычка не найдена")
    active = await session.scalar(select(func.count()).where(Habit.user_id == user.id, Habit.archived.is_(False)))
    if h.archived and active >= MAX_HABITS:
        raise HTTPException(409, f"Не больше {MAX_HABITS} привычек")
    if h.archived:
        h.archived = False
        await record_activity(session, habit_id, True, clock.today())
    receipt = await settle_habits(session, user.id, clock.today())
    return await habit_list(session, user, with_xp=with_xp, receipt=receipt)


class HabitPatch(BaseModel):
    remind_at: str | None = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")  # None turns the reminder off


@router.patch("/habits/{habit_id}")
async def patch_habit(habit_id: int, body: HabitPatch, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session), with_xp: bool = False):
    user = await get_or_create_user(tg, session)
    await lock_habits(session, user)
    (await own(session, habit_id, user)).remind_at = body.remind_at
    return await habit_list(session, user, with_xp=with_xp)


async def tick_from_bot(session: AsyncSession, telegram_id: int, habit_id: int, done: bool = True) -> Habit | None:
    """A habit button in the chat: ticks (or unticks) today, in the user's zone. None if it isn't theirs any more."""
    user = await session.scalar(select(User).where(User.telegram_id == telegram_id))
    if user is None:
        return None
    await lock_habits(session, user)
    h = await session.get(Habit, habit_id, populate_existing=True)
    if h is None or h.user_id != user.id or h.archived:
        return None
    clock.use_tz(user.device_tz)
    try:
        today = clock.today()
    finally:
        clock.use_tz(None)
    await set_habit_check(session, user.id, h.id, today, done, current=True)
    await session.commit()
    return h


class CheckIn(BaseModel):
    done: bool  # a state, not a toggle: a double tap can't undo itself
    day: date | None = None  # ticked offline: the day it was ticked (today or yesterday)


@router.post("/habits/{habit_id}/check")
async def check(habit_id: int, body: CheckIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session), with_xp: bool = False):
    user = await get_or_create_user(tg, session)
    await lock_habits(session, user)
    await own(session, habit_id, user)
    day = clock.recent_day(body.day)
    receipt = await set_habit_check(session, user.id, habit_id, day, body.done, current=day == clock.today(), award_eligible=body.day in (None, day))
    return await habit_list(session, user, with_xp=with_xp, receipt=receipt)
