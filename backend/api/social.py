"""Friends (by invite link), a weekly leaderboard, friendly duels and a shareable progress card.

The API has no bot connection: anything to send in Telegram goes to the `outbox` table and the bot sends it.
"""
import asyncio
import re
import secrets
import time
from datetime import date, timedelta
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import delete, func, or_, select

from backend.api.daily import active_days, streak_state
from backend.api.deps import get_or_create_user, telegram_user
from backend.core import clock
from backend.core.config import settings
from backend.core.gamification import BOOST_HOURS, BOOST_MAX_BONUS, MAX_INVITE_REWARDS, level_progress
from backend.database.db import AsyncSession, get_session
from backend.database.models import Cheer, Duel, Friendship, Outbox, Profile, User, WorkoutLog, WorkoutSet, XpEvent
from backend.database.rewards import award_xp
from backend.database import economy as economy_v2

router = APIRouter(prefix="/api")
USERNAME_FILE = Path(__file__).resolve().parents[2] / ".bot_username"  # written by the bot at startup
MAX_FRIENDS = 100
METRICS = {"xp": "XP", "workouts": "тренировок"}

# Anti-abuse. A second (fake) Telegram account costs nothing, so rewards go only for real, sustained activity:
INVITE_ACTIVE_DAYS = 3        # an invited friend earns the inviter XP after 3 active days within 14 days of joining
INVITE_WINDOW_DAYS = 14
MIN_ACCOUNT_AGE_DAYS = 7      # both duelists must have used Nextly for a week before the duel starts
WIN_MIN = {"xp": 25, "workouts": 1}    # per 3 days: the winner must really have done something...
LOSER_MIN = {"xp": 10, "workouts": 0}  # ...and so must the loser (an idle fake opponent gives no reward)
WORKOUT_MIN_SETS = 3          # a duel workout counts with 3+ sets, at most one per day
PAIR_COOLDOWN_DAYS = 14       # one rewarded win per pair of friends per two weeks
MAX_REWARDED_WINS_PER_MONTH = 2  # per winner, in 30 days: a set of second accounts can't make it a weekly income
FRIENDS_BEFORE_DAYS = 7       # friends for a week before the duel: an account made for the duel doesn't qualify
REAL_DAYS_BEFORE = 5          # both had 5 real days (a full diary or a workout) in the 14 days before the duel
MAX_PENDING_CHALLENGES = 3


def name(u: User) -> str:
    return (u.first_name or "").strip() or (u.username and f"@{u.username}") or "Друг"


def bot_username() -> str:
    try:
        return USERNAME_FILE.read_text(encoding="utf-8").strip()
    except OSError:
        return settings.bot_username


async def invite_code(session: AsyncSession, user: User) -> str:
    if not user.invite_code:
        user.invite_code = secrets.token_urlsafe(8)[:10].replace("-", "x").replace("_", "y")
        await session.commit()
    return user.invite_code


def notify(session: AsyncSession, user: User, text: str, kind: str = "text", card: dict | None = None, *, about: list[int]) -> None:
    """card: the poster the text goes under (bot/posters.py queued()); without it, or if it fails, plain text.
    about: ids of the other people the text or the poster names, [] if nobody: it goes out only while each of them agrees to it."""
    session.add(Outbox(telegram_id=user.telegram_id, text=text, kind=kind, user_id=user.id, card=card,
                       about=sorted({i for i in about if i != user.id})))


async def befriend(session: AsyncSession, code: str, telegram_id: int, first_name: str | None) -> User | None:
    """The person with `telegram_id` opened someone's invite link: make them friends (both notified).
    Returns the inviter, or None for a bad code / own link / already friends."""
    inviter = await session.scalar(select(User).where(User.invite_code == code))
    if inviter is None or inviter.telegram_id == telegram_id:
        return None
    me = await session.scalar(select(User).where(User.telegram_id == telegram_id))
    new = me is None
    if new:
        me = User(telegram_id=telegram_id, first_name=first_name)
        session.add(me)
        await session.flush()
    if await session.get(Friendship, (me.id, inviter.id)):
        return None
    if await session.scalar(select(func.count()).where(Friendship.user_id == inviter.id)) >= MAX_FRIENDS:
        return None
    session.add_all([Friendship(user_id=me.id, friend_id=inviter.id), Friendship(user_id=inviter.id, friend_id=me.id)])
    if new:  # only people who never used Nextly before count as invited (no re-inviting existing friends for XP)
        me.invited_by_id = inviter.id
    notify(session, inviter, f"🤝 {name(me)} теперь у тебя в друзьях. Загляни в рейтинг недели или вызови на дуэль.", about=[me.id])
    await session.commit()
    return inviter


async def week_xp(session: AsyncSession, user_ids: list[int]) -> dict[int, int]:
    monday = clock.today() - timedelta(days=clock.today().weekday())
    rows = await session.execute(
        select(XpEvent.user_id, func.sum(XpEvent.xp))
        .where(XpEvent.user_id.in_(user_ids), XpEvent.created_at >= clock.local_start(monday))
        .group_by(XpEvent.user_id)
    )
    return {uid: int(xp) for uid, xp in rows}


async def friends_of(session: AsyncSession, user: User) -> list[User]:
    return list(await session.scalars(
        select(User).join(Friendship, Friendship.friend_id == User.id).where(Friendship.user_id == user.id)
    ))


@router.get("/friends")
async def friends(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Invite link and the weekly leaderboard (you included)."""
    user = await get_or_create_user(tg, session)
    people = [user, *await friends_of(session, user)]
    xp = await week_xp(session, [u.id for u in people])
    cheered = set(await session.scalars(select(Cheer.to_user_id).where(Cheer.from_user_id == user.id, Cheer.day == clock.today())))
    board = []
    for u in people:
        clock.use_tz(u.device_tz)  # each person's streak by their own calendar
        streak, _ = await streak_state(session, u, clock.today())
        trained = await session.scalar(select(WorkoutLog.id).where(  # their workout today: something to cheer
            WorkoutLog.user_id == u.id, WorkoutLog.completed_at.is_not(None), WorkoutLog.completed_at >= clock.local_start(clock.today())).limit(1))
        board.append({"id": u.id, "name": name(u), "me": u.id == user.id, "level": level_progress(u.xp)["level"],
                      "week_xp": xp.get(u.id, 0), "streak": streak, "trained_today": trained is not None,
                      "cheered": u.id in cheered, "registered": await session.get(Profile, u.id) is not None, "style": u.name_style})
    clock.use_tz(user.device_tz)
    board.sort(key=lambda r: (-r["week_xp"], -r["streak"], not r["me"]))
    code, bot = await invite_code(session, user), bot_username()
    return {"invite_link": f"https://t.me/{bot}?start=f{code}" if bot else None, "board": board,
            "group_link": f"https://t.me/{bot}?startgroup=nextly" if bot else None}  # add the bot to a group chat


class CheerIn(BaseModel):
    emoji: Literal["👏", "🔥", "💪"] = "👏"


@router.post("/friends/{friend_id}/cheer")
async def cheer(friend_id: int, body: CheerIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """👏 for a friend's workout: they get it in the bot. Once per friend a day, so it stays something that matters."""
    from sqlalchemy.dialects.postgresql import insert

    user = await get_or_create_user(tg, session)
    friend = next((f for f in await friends_of(session, user) if f.id == friend_id), None)
    if friend is None:
        raise HTTPException(404, "Это не твой друг в Nextly")
    fresh = await session.scalar(insert(Cheer).values(from_user_id=user.id, to_user_id=friend.id, day=clock.today(), emoji=body.emoji)
                                 .on_conflict_do_nothing().returning(Cheer.day))
    if fresh:
        notify(session, friend, f"{body.emoji} {name(user)} отмечает твою тренировку сегодня.", about=[user.id])
    await session.commit()
    return {"ok": True, "sent": fresh is not None}


@router.delete("/friends/{friend_id}")
async def remove_friend(friend_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await session.execute(delete(Friendship).where(
        or_((Friendship.user_id == user.id) & (Friendship.friend_id == friend_id),
            (Friendship.user_id == friend_id) & (Friendship.friend_id == user.id))
    ))
    await session.commit()
    return {"ok": True}


async def reward_invites(session: AsyncSession) -> int:
    """Inviters get XP once their invited friend has really used Nextly: registered and with a full diary or a workout on INVITE_ACTIVE_DAYS
    different days within INVITE_WINDOW_DAYS of joining (up to MAX_INVITE_REWARDS friends). Run by the bot."""
    since = clock.now() - timedelta(days=INVITE_WINDOW_DAYS)
    given = 0
    for user in await session.scalars(
        select(User).join(Profile, Profile.user_id == User.id).where(User.invited_by_id.is_not(None), User.created_at >= since)
    ):
        key = f"invite:{user.id}"
        if await session.scalar(select(XpEvent.id).where(XpEvent.event_key == key)):
            continue
        clock.use_tz(user.device_tz)
        days = await active_days(session, user, clock.local(user.created_at).date())
        clock.use_tz(None)
        # real days, not "a glass of water" from a second account: a full diary (800+ kcal) or a workout
        if sum(1 for v in days.values() if v["kcal"] >= 800 or v["workouts"]) < INVITE_ACTIVE_DAYS:
            continue
        inviter = await session.get(User, user.invited_by_id)
        if inviter is None or await session.scalar(
            select(func.count()).where(XpEvent.user_id == inviter.id, XpEvent.event_type == "friend_invited")
        ) >= MAX_INVITE_REWARDS:
            continue
        if await award_xp(session, inviter.id, "friend_invited", key):
            notify(session, inviter, f"🎉 {name(user)} уже {INVITE_ACTIVE_DAYS} дня с Nextly по твоему приглашению — +50 XP!", card={
                "kind": "result", "scene": "award", "icon": "flame", "title": "Друг", "word": "с Nextly", "right": "Приглашение", "big": "+50", "unit": "XP",
                "note": f"{name(user)} уже {INVITE_ACTIVE_DAYS} дня ведёт дневник по твоему приглашению", "items": []}, about=[user.id])
            await session.commit()
            given += 1
    return given


# ---- Duels ----

async def score(session: AsyncSession, user_id: int, metric: str, start, end) -> int:
    if metric == "xp":  # the duel bonus and its boost don't count towards other duels
        q = select(func.coalesce(func.sum(XpEvent.xp), 0)).where(
            XpEvent.user_id == user_id, XpEvent.created_at >= start, XpEvent.created_at < end,
            XpEvent.event_type.not_in(("duel_win", "boost_bonus", "workout_logged")))
    else:  # real workouts only: 3+ sets, at most one counted per day
        real = (select(WorkoutLog.completed_at).join(WorkoutSet, WorkoutSet.workout_log_id == WorkoutLog.id)
                .where(WorkoutLog.user_id == user_id, WorkoutLog.completed_at >= start, WorkoutLog.completed_at < end, WorkoutLog.after.is_(False))
                .group_by(WorkoutLog.id).having(func.count(WorkoutSet.id) >= WORKOUT_MIN_SETS).subquery())
        q = select(func.count(func.distinct(func.date(real.c.completed_at))))
    return int(await session.scalar(q) or 0)


async def no_reward_reason(session: AsyncSession, d: Duel, winner: User, loser: User, won: int, lost: int) -> str | None:
    """Why this win earns nothing (anti-abuse), or None if it is rewarded."""
    if await economy_v2.managed(session,winner.id) or await economy_v2.managed(session,loser.id):
        return "в новой системе наград старая дуэль завершена без валютной награды"
    scale = d.days / 3
    for u in (winner, loser):
        if not await session.get(Profile, u.id) or u.created_at > d.starts_at - timedelta(days=MIN_ACCOUNT_AGE_DAYS):
            return "награда — только когда оба пользуются Nextly хотя бы неделю"
    if won < WIN_MIN[d.metric] * scale:
        return "для награды победителю нужно больше активности"
    if lost < LOSER_MIN[d.metric] * scale:
        return "соперник почти не участвовал"
    since = await session.scalar(select(Friendship.created_at).where(Friendship.user_id == winner.id, Friendship.friend_id == loser.id))
    if since is None or since > d.starts_at - timedelta(days=FRIENDS_BEFORE_DAYS):
        return f"награда — когда вы друзья хотя бы {FRIENDS_BEFORE_DAYS} дней до дуэли"
    for u in (winner, loser):
        if await real_days(session, u, d.starts_at) < REAL_DAYS_BEFORE:
            return "награда — когда оба по-настоящему пользуются Nextly: дневник или тренировки хотя бы 5 дней из 14 до дуэли"
    pair = or_((Duel.challenger_id == d.challenger_id) & (Duel.opponent_id == d.opponent_id),
               (Duel.challenger_id == d.opponent_id) & (Duel.opponent_id == d.challenger_id))
    if await session.scalar(select(Duel.id).where(pair, Duel.rewarded, Duel.ends_at > d.ends_at - timedelta(days=PAIR_COOLDOWN_DAYS)).limit(1)):
        return f"с этим другом награда бывает раз в {PAIR_COOLDOWN_DAYS} дней"
    if await session.scalar(select(func.count()).where(Duel.winner_id == winner.id, Duel.rewarded,
                                                       Duel.ends_at > d.ends_at - timedelta(days=30))) >= MAX_REWARDED_WINS_PER_MONTH:
        return f"наград за победы — не больше {MAX_REWARDED_WINS_PER_MONTH} в месяц"
    return None


async def real_days(session: AsyncSession, user: User, before) -> int:
    """Days in the 14 before `before` with a full diary (800+ kcal) or a completed workout, in the user's calendar."""
    clock.use_tz(user.device_tz)
    try:
        end = clock.local(before).date()
        days = await active_days(session, user, end - timedelta(days=14))
        return sum(1 for d, v in days.items() if d < end and (v["kcal"] >= 800 or v["workouts"]))
    finally:
        clock.use_tz(None)


def plural_days(n: int) -> str:
    return f"{n} {'день' if n % 10 == 1 and n % 100 != 11 else 'дня' if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14) else 'дней'}"


async def finish_duels(session: AsyncSession) -> int:
    """Close duels whose time is up: pick the winner, give the bonus, tell both. Called by the API and the bot."""
    done = 0
    for d in await session.scalars(select(Duel).where(Duel.status == "active", Duel.ends_at <= func.now()).with_for_update(skip_locked=True)):
        a, b = await session.get(User, d.challenger_id), await session.get(User, d.opponent_id)
        sa, sb = await score(session, a.id, d.metric, d.starts_at, d.ends_at), await score(session, b.id, d.metric, d.starts_at, d.ends_at)
        d.status, d.winner_id = "done", (a.id if sa > sb else b.id if sb > sa else None)
        why = None
        if d.winner_id:
            winner, loser = (a, b) if d.winner_id == a.id else (b, a)
            why = await no_reward_reason(session, d, winner, loser, max(sa, sb), min(sa, sb))
            d.rewarded = why is None
        for me, other, mine, theirs in ((a, b, sa, sb), (b, a, sb, sa)):
            result = ("Ничья — оба молодцы." if mine == theirs else f"В этот раз победа за {name(other)}. Реванш?" if mine < theirs
                      else f"🏆 Победа! +40 XP и бустер ×1,5 XP на {BOOST_HOURS} часа (до +{BOOST_MAX_BONUS} XP)." if d.rewarded
                      else f"🏆 Победа! Без награды: {why}.")
            won = mine > theirs
            notify(session, me, f"⚔️ Дуэль с {name(other)} окончена: {mine} : {theirs} {METRICS[d.metric]}. {result}", card={
                "kind": "result", "scene": "award" if won else "stats", "icon": "flame", "title": "Дуэль:", "right": "Дуэль",
                "word": "победа!" if won else "ничья" if mine == theirs else "реванш?", "big": f"{mine} : {theirs}", "unit": METRICS[d.metric],
                "note": f"Соперник: {name(other)}", "items": [["check", str(mine), "у тебя"], ["bars", str(theirs), "у соперника"],
                    ["flame", "+40 XP" if won and d.rewarded else "0 XP", "награда"]]}, about=[other.id])
        await session.commit()
        if d.rewarded and await award_xp(session, d.winner_id, "duel_win", f"duel:{d.id}"):
            winner = await session.get(User, d.winner_id)
            if not (winner.boost_until and winner.boost_until > clock.now()):  # an active boost isn't extended
                winner.boost_until = clock.now() + timedelta(hours=BOOST_HOURS)
            await session.commit()
        done += 1
    return done


async def duel_out(session: AsyncSession, d: Duel, user: User) -> dict:
    other = await session.get(User, d.opponent_id if d.challenger_id == user.id else d.challenger_id)
    out = {"id": d.id, "metric": d.metric, "days": d.days, "status": d.status, "incoming": d.opponent_id == user.id,
           "rival": name(other), "rival_id": other.id,
           "ends_at": d.ends_at.isoformat() if d.ends_at else None,
           "result": None if d.status != "done" else "draw" if d.winner_id is None else "win" if d.winner_id == user.id else "loss"}
    if d.status in ("active", "done"):
        end = min(d.ends_at, clock.now())
        out["me"] = await score(session, user.id, d.metric, d.starts_at, end)
        out["them"] = await score(session, other.id, d.metric, d.starts_at, end)
    return out


@router.get("/duels")
async def duels(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await finish_duels(session)
    rows = await session.scalars(
        select(Duel).where(or_(Duel.challenger_id == user.id, Duel.opponent_id == user.id), Duel.status != "declined")
        .order_by(Duel.created_at.desc()).limit(20)
    )
    return [await duel_out(session, d, user) for d in rows]


class DuelIn(BaseModel):
    friend_id: int
    metric: Literal["xp", "workouts"]
    days: Literal[3, 7]


@router.post("/duels")
async def challenge(body: DuelIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    if not await session.get(Friendship, (user.id, body.friend_id)):
        raise HTTPException(404, "Сначала добавь друга по ссылке")
    if await economy_v2.managed(session,user.id) or await economy_v2.managed(session,body.friend_id):
        raise HTTPException(409,"Новые дуэли временно недоступны для новой системы наград")
    if not await session.get(Profile, user.id):
        raise HTTPException(403, "Заполни анкету, чтобы участвовать в дуэлях")
    if not await session.get(Profile, body.friend_id):
        raise HTTPException(403, "Друг ещё не заполнил анкету — дуэли только между зарегистрированными")
    if await session.scalar(select(func.count()).where(Duel.challenger_id == user.id, Duel.status == "pending")) >= MAX_PENDING_CHALLENGES:
        raise HTTPException(429, "Дождись ответа на уже отправленные вызовы")
    pair = or_((Duel.challenger_id == user.id) & (Duel.opponent_id == body.friend_id),
               (Duel.challenger_id == body.friend_id) & (Duel.opponent_id == user.id))
    if await session.scalar(select(Duel.id).where(pair, Duel.status.in_(("pending", "active"))).limit(1)):
        raise HTTPException(409, "С этим другом уже идёт дуэль")
    d = Duel(challenger_id=user.id, opponent_id=body.friend_id, metric=body.metric, days=body.days)
    session.add(d)
    goal = "больше XP" if body.metric == "xp" else "больше тренировок"
    notify(session, await session.get(User, body.friend_id),
           f"⚔️ {name(user)} вызывает тебя на дуэль: кто наберёт {goal} за {plural_days(body.days)}. Принять можно в приложении: Прогресс → Друзья.", about=[user.id])
    await session.commit()
    return await duel_out(session, d, user)


async def incoming(session: AsyncSession, duel_id: int, user: User) -> Duel:
    d = await session.get(Duel, duel_id)
    if d is None or d.opponent_id != user.id:
        raise HTTPException(404, "Дуэль не найдена")
    if d.status != "pending":
        raise HTTPException(409, "На этот вызов уже ответили")
    return d


@router.post("/duels/{duel_id}/accept")
async def accept(duel_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    d = await incoming(session, duel_id, user)
    if await economy_v2.managed(session,user.id) or await economy_v2.managed(session,d.challenger_id):
        raise HTTPException(409,"Новые дуэли временно недоступны для новой системы наград")
    d.status, d.starts_at = "active", clock.now()
    d.ends_at = d.starts_at + timedelta(days=d.days)
    notify(session, await session.get(User, d.challenger_id), f"⚔️ {name(user)} принял(а) вызов. Дуэль началась — {plural_days(d.days)}, вперёд!", about=[user.id])
    await session.commit()
    return await duel_out(session, d, user)


@router.post("/duels/{duel_id}/decline")
async def decline(duel_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    d = await incoming(session, duel_id, user)
    d.status = "declined"
    await session.commit()
    return {"ok": True}


# ---- Share: the bot sends you a card with this week's results and your invite link, ready to forward ----

class ShareIn(BaseModel):
    kind: Literal["week", "month"] = "week"


@router.post("/share")
async def share(body: ShareIn | None = None, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """The card to the chat with the bot (no Stories on desktop): the week, or the challenge of the month."""
    user = await get_or_create_user(tg, session)
    kind = "month_card" if body and body.kind == "month" else "share"
    text = "Моя неделя в Nextly 💪"
    if kind == "month_card":
        from backend.api.monthly import days, story_numbers

        m = await story_numbers(session, user)  # 404 when they aren't taking part
        text = f"{m['emoji']} {m['title']} в Nextly: {days(m['score'], m)}, {m['rank']}-е место из {m['total']}"
    waiting = await session.scalar(select(Outbox.id).where(Outbox.user_id == user.id, Outbox.kind == kind, Outbox.sent_at.is_(None)).limit(1))
    if not waiting:  # a double tap doesn't send two cards
        code, bot = await invite_code(session, user), bot_username()
        link = f"\n\nПрисоединяйся: https://t.me/{bot}?start=f{code}" if bot else ""
        notify(session, user, text + link, kind=kind, about=[])
        await session.commit()
    return {"ok": True}


async def pending_messages(session: AsyncSession, limit: int = 100) -> list[Outbox]:
    due = Outbox.send_after.is_(None) | (Outbox.send_after <= func.now())
    return list(await session.scalars(select(Outbox).where(Outbox.sent_at.is_(None), due).order_by(Outbox.id).limit(limit)))


# ---- Stories: the Mini App asks for a picture, Telegram's story editor downloads it by a one-time public link ----

async def week_numbers(session: AsyncSession, user: User) -> dict:
    """This week (from Monday, in the current clock's zone): streak, XP, workouts, level."""
    today = clock.today()
    monday = clock.local_start(today - timedelta(days=today.weekday()))
    xp = await session.scalar(select(func.coalesce(func.sum(XpEvent.xp), 0)).where(XpEvent.user_id == user.id, XpEvent.created_at >= monday))
    workouts = await session.scalar(select(func.count(WorkoutLog.id)).where(WorkoutLog.user_id == user.id, WorkoutLog.completed_at >= monday))
    streak, _ = await streak_state(session, user, today)
    return {"streak": streak, "week_xp": int(xp), "workouts": workouts or 0, "level": level_progress(user.xp)["level"]}


# shortcut: pictures live in this process's memory for an hour; fine for one API process, use disk if there are several
STORY_TTL = 3600
_stories: dict[str, tuple[float, bytes]] = {}


class StoryIn(BaseModel):
    kind: Literal["week", "duel", "month", "wrap"]
    duel_id: int | None = None
    week_end: date | None = None
    month: str | None = None
    motion: bool = False
    skin: Literal["original", "lime", "black"] = "original"
    theme: Literal["dark", "green", "light"] | None = None


@router.post("/story")
async def story(body: StoryIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    from backend.bot import cards

    user = await get_or_create_user(tg, session)
    theme = user.theme if user.theme in cards.THEMES else None
    bot = bot_username()
    if body.kind == "duel":
        d = await session.get(Duel, body.duel_id or 0)
        if d is None or d.status != "done" or d.winner_id != user.id:
            raise HTTPException(404, "Это не твоя победа")
        out = await duel_out(session, d, user)
        png = await asyncio.to_thread(cards.story_duel, name(user), out["rival"], out["me"], out["them"], d.metric, d.days,
                                      d.rewarded, bot, theme, user.accent)
        text = f"Победа в дуэли в Nextly 🏆 {out['me']} : {out['them']}"
    elif body.kind == "wrap":
        from backend.api.wrap import make_month_media
        from backend.api import week_poster
        data,w = await make_month_media(session,user,body.month,body.skin,body.theme)
        # No name, personal health details, or referral identity in the public image/caption.
        link = f"https://t.me/{bot}?start=month" if bot else None
        text = f"{'Итоги месяца' if w['complete'] else 'Итоги на сегодня'} · {w['month'][5:]}.{w['month'][2:4]} · Nextly"
        return {"url":week_poster.remember(user.id,data,"png",kind="month"), "text":text, "link":link, "format":"png"}
    elif body.kind == "month":
        from backend.api.monthly import days, story_numbers

        m = await story_numbers(session, user)
        png = await asyncio.to_thread(cards.story_month, name(user), m, bot, theme, user.accent)
        text = f"{m['emoji']} {m['title']} в Nextly: {days(m['score'], m)}, {m['rank']}-е место из {m['total']}"
    else:
        from backend.api import week_poster
        data, fmt, recap = await week_poster.make_media(session,user,body.week_end,body.skin,body.motion,body.theme)
        text = f"Моя неделя в Nextly · Ударных дней: {recap['strike_days']}"
        # Generic bot launch, not a user-identifying referral created just for a poster.
        link = f"https://t.me/{bot}?start=week" if bot else None
        return {"url":week_poster.remember(user.id,data,fmt), "text":f"{text}\n{link}" if link else text,
                "link":link,"format":fmt}
    now = time.monotonic()
    for k in [k for k, (t, _) in _stories.items() if now - t > STORY_TTL]:
        del _stories[k]
    token = secrets.token_urlsafe(16)
    _stories[token] = (now, png)
    link = f"https://t.me/{bot}?start=f{await invite_code(session, user)}" if bot else None
    return {"url": f"/api/story/{token}.png", "text": f"{text}\nПрисоединяйся: {link}" if link else text, "link": link}


@router.get("/story/week-download")
async def week_download(week_end: date | None = None, motion: bool = False,
                        skin: Literal["original","lime","black"] = "original",
                        theme: Literal["dark","green","light"] | None = None,
                        tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Authenticated direct download: no public token needed outside native Telegram."""
    from backend.api import week_poster
    user = await get_or_create_user(tg,session)
    data,fmt,_ = await week_poster.make_media(session,user,week_end,skin,motion,theme)
    return week_poster.response(data,fmt,True)


@router.get("/story/month-download")
async def month_download(month: str, skin: Literal["original","lime","black"] = "original",
                         theme: Literal["dark","green","light"] | None = None,
                         tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    from backend.api import week_poster
    from backend.api.wrap import make_month_media
    user = await get_or_create_user(tg,session)
    data,_ = await make_month_media(session,user,month,skin,theme)
    return week_poster.response(data,"png",True,kind="month")


@router.get("/story/month/{token}.png")
async def month_story_media(token: str, download: bool = False, session: AsyncSession = Depends(get_session)):
    from backend.api import legal, week_poster
    owner,data = week_poster.retrieve(token,"png",kind="month")
    user = await session.get(User,owner)
    if user is None or (legal.ready() and not legal.agreed(user)):
        week_poster.forget_week_posters(owner)
        raise HTTPException(404,"Файл истёк")
    return week_poster.response(data,"png",download,kind="month")


@router.get("/story/week/{token}.{fmt}")
async def week_story_media(token: str, fmt: Literal["png","mp4"], download: bool = False,
                           session: AsyncSession = Depends(get_session)):
    from backend.api import legal, week_poster
    owner,data = week_poster.retrieve(token,fmt)
    user = await session.get(User,owner)
    if user is None or (legal.ready() and not legal.agreed(user)):
        week_poster.forget_week_posters(owner)
        raise HTTPException(404,"Файл истёк")
    return week_poster.response(data,fmt,download)


@router.get("/story/{token}.png")
async def story_image(token: str):
    """Public on purpose (Telegram fetches it without the user's signature); the token is unguessable and expires."""
    item = _stories.get(token) if re.fullmatch(r"[\w-]{16,32}", token) else None
    if item is None or time.monotonic() - item[0] > STORY_TTL:
        raise HTTPException(404, "Картинка устарела")
    return Response(item[1], media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})


__all__ = ["router", "befriend", "finish_duels", "pending_messages", "reward_invites"]
