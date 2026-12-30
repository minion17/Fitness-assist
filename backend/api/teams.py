"""Teams of friends: one weekly goal for all (workouts or kilograms lifted) and a table of who added how much this week.
Workouts written in afterwards and imported ones don't count, as in duels and group ratings."""
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from backend.api.deps import get_or_create_user, telegram_user
from backend.api.social import friends_of, name, notify
from backend.core import clock
from backend.database.db import AsyncSession, get_session
from backend.database.models import Team, TeamMember, User, WorkoutLog, WorkoutSet

router = APIRouter(prefix="/api")
MAX_MEMBERS = 10
MAX_TEAMS = 3  # one person, at once
GOALS = {"workouts": (1, 200), "tonnage": (100, 1_000_000)}


async def week_numbers(session: AsyncSession, user_ids: list[int], monday: date | None = None) -> dict[int, tuple[int, int]]:
    """user -> (finished workouts, kg lifted) in the week from `monday` (this one by default)."""
    monday = monday or clock.today() - timedelta(days=clock.today().weekday())
    done = (WorkoutLog.user_id.in_(user_ids), WorkoutLog.started_at >= clock.local_start(monday),
            WorkoutLog.started_at < clock.local_start(monday + timedelta(days=7)), WorkoutLog.completed_at.is_not(None), WorkoutLog.after.is_(False))
    counts = dict((await session.execute(select(WorkoutLog.user_id, func.count()).where(*done).group_by(WorkoutLog.user_id))).all())
    kg = dict((await session.execute(
        select(WorkoutLog.user_id, func.sum(WorkoutSet.weight_kg * func.coalesce(WorkoutSet.reps, 0)))
        .join(WorkoutSet, WorkoutSet.workout_log_id == WorkoutLog.id).where(*done).group_by(WorkoutLog.user_id))).all())
    return {u: (int(counts.get(u, 0)), round(kg.get(u) or 0)) for u in user_ids}


async def team_out(session: AsyncSession, t: Team, me: User) -> dict:
    rows = (await session.execute(select(User, TeamMember.joined).join(TeamMember, TeamMember.user_id == User.id)
                                  .where(TeamMember.team_id == t.id))).all()
    numbers = await week_numbers(session, [u.id for u, joined in rows if joined])
    key = 0 if t.goal_kind == "workouts" else 1
    members = sorted(({"id": u.id, "name": "Ты" if u.id == me.id else name(u), "me": u.id == me.id, "joined": joined,
                       "workouts": numbers.get(u.id, (0, 0))[0], "tonnage": numbers.get(u.id, (0, 0))[1]} for u, joined in rows),
                     key=lambda m: (not m["joined"], -(m["workouts"], m["tonnage"])[key], not m["me"]))
    mine = next((m for m in members if m["me"]), None)
    total = sum(n[key] for n in numbers.values())
    return {"id": t.id, "name": t.name, "goal_kind": t.goal_kind, "goal": t.goal, "total": total, "mine": t.creator_id == me.id,
            "invited": bool(mine and not mine["joined"]), "members": members}


async def joined_count(session: AsyncSession, user: User) -> int:
    return await session.scalar(select(func.count()).select_from(TeamMember).where(TeamMember.user_id == user.id, TeamMember.joined.is_(True)))


@router.get("/teams")
async def list_teams(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    ts = await session.scalars(select(Team).join(TeamMember, TeamMember.team_id == Team.id).where(TeamMember.user_id == user.id)
                               .order_by(Team.id))
    return [await team_out(session, t, user) for t in ts]


class GoalIn(BaseModel):
    goal_kind: Literal["workouts", "tonnage"] = "workouts"
    goal: int

    def checked(self) -> "GoalIn":
        low, high = GOALS[self.goal_kind]
        if not low <= self.goal <= high:
            raise HTTPException(422, "Цель: от 1 до 200 тренировок" if self.goal_kind == "workouts" else "Цель: от 100 кг")
        return self


class TeamIn(GoalIn):
    name: str = Field(min_length=2, max_length=40)
    friend_ids: list[int] = Field(default_factory=list, max_length=MAX_MEMBERS - 1)


async def invite(session: AsyncSession, t: Team, by: User, ids: list[int]) -> int:
    """Friends of `by` not in the team yet, up to MAX_MEMBERS in all; each gets a message. How many were invited."""
    friends = {f.id: f for f in await friends_of(session, by)}
    inside = set(await session.scalars(select(TeamMember.user_id).where(TeamMember.team_id == t.id)))
    new = [friends[i] for i in dict.fromkeys(ids) if i in friends and i not in inside][:MAX_MEMBERS - len(inside)]
    for f in new:
        session.add(TeamMember(team_id=t.id, user_id=f.id, joined=False))
        notify(session, f, f"🤝 {name(by)} зовёт тебя в команду «{t.name}». Принять — в Nextly: Прогресс → Друзья.", about=[by.id])
    return len(new)


@router.post("/teams")
async def create_team(body: TeamIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    body.checked()
    if await joined_count(session, user) >= MAX_TEAMS:
        raise HTTPException(409, f"Не больше {MAX_TEAMS} команд одновременно")
    t = Team(creator_id=user.id, name=body.name.strip(), goal_kind=body.goal_kind, goal=body.goal)
    session.add(t)
    await session.flush()
    session.add(TeamMember(team_id=t.id, user_id=user.id, joined=True))
    await session.flush()
    await invite(session, t, user, body.friend_ids)
    await session.commit()
    return await team_out(session, t, user)


async def membership(session: AsyncSession, tid: int, user: User) -> tuple[Team, TeamMember]:
    t = await session.get(Team, tid)
    m = await session.get(TeamMember, (tid, user.id))
    if t is None or m is None:
        raise HTTPException(404, "Команда не найдена")
    return t, m


@router.post("/teams/{tid}/join")
async def join_team(tid: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    t, m = await membership(session, tid, user)
    if not m.joined:
        if await joined_count(session, user) >= MAX_TEAMS:
            raise HTTPException(409, f"Не больше {MAX_TEAMS} команд одновременно")
        m.joined = True
        if (creator := await session.get(User, t.creator_id)) and creator.id != user.id:
            notify(session, creator, f"🤝 {name(user)} теперь в команде «{t.name}»", about=[user.id])
        await session.commit()
    return await team_out(session, t, user)


@router.post("/teams/{tid}/leave")
async def leave_team(tid: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Decline an invitation or quit; the last one out closes the team."""
    user = await get_or_create_user(tg, session)
    t, m = await membership(session, tid, user)
    await session.delete(m)
    await session.flush()
    if not await session.scalar(select(func.count()).select_from(TeamMember).where(TeamMember.team_id == tid, TeamMember.joined.is_(True))):
        await session.delete(t)
    await session.commit()
    return {"ok": True}


class InviteIn(BaseModel):
    friend_ids: list[int] = Field(min_length=1, max_length=MAX_MEMBERS - 1)


@router.post("/teams/{tid}/invite")
async def invite_friends(tid: int, body: InviteIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    t, m = await membership(session, tid, user)
    if not m.joined:
        raise HTTPException(409, "Сначала прими приглашение")
    if not await invite(session, t, user, body.friend_ids):
        raise HTTPException(409, f"В команде уже {MAX_MEMBERS} человек или эти друзья уже в ней")
    await session.commit()
    return await team_out(session, t, user)


@router.put("/teams/{tid}/goal")
async def set_goal(tid: int, body: GoalIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    t, _ = await membership(session, tid, user)
    if t.creator_id != user.id:
        raise HTTPException(403, "Цель меняет тот, кто создал команду")
    body.checked()
    t.goal_kind, t.goal = body.goal_kind, body.goal
    await session.commit()
    return await team_out(session, t, user)


async def team_results(session: AsyncSession) -> int:
    """On Monday each team gets last week's result in the bot: the total against the goal and who added the most.
    Once per team and week (Team.results_for). Run by the bot every minute."""
    monday = clock.today() - timedelta(days=clock.today().weekday())
    last = monday - timedelta(days=7)
    sent = 0
    for t in list(await session.scalars(select(Team).where((Team.results_for.is_(None)) | (Team.results_for < last),
                                                          Team.created_at < clock.local_start(monday)))):
        ids = list(await session.scalars(select(TeamMember.user_id).where(TeamMember.team_id == t.id, TeamMember.joined.is_(True))))
        numbers = await week_numbers(session, ids, last)
        key = 0 if t.goal_kind == "workouts" else 1
        total = sum(n[key] for n in numbers.values())
        unit = (lambda n: f"{n} трен.") if key == 0 else (lambda n: f"{n:,} кг".replace(",", " "))
        best = max(ids, key=lambda u: numbers[u][key], default=None)
        users = {u.id: u for u in await session.scalars(select(User).where(User.id.in_(ids)))}
        head = f"🏆 Команда «{t.name}» взяла цель недели: {unit(total)} из {unit(t.goal)}!" if total >= t.goal \
            else f"🤝 Команда «{t.name}» за неделю: {unit(total)} из {unit(t.goal)}. На этой добьём!"
        star = f" Больше всех — {name(users[best])}: {unit(numbers[best][key])}." if best and numbers[best][key] else ""
        for uid in ids:
            top = sorted(ids, key=lambda u: -numbers[u][key])[:3]
            notify(session, users[uid], head + star, card={
                "kind": "result", "scene": "award" if total >= t.goal else "stats", "icon": "bars", "title": "Команда:", "right": "Итоги недели",
                "word": "цель взята!" if total >= t.goal else "итоги", "big": f"{total:,}".replace(",", " "), "unit": f"из {unit(t.goal)}", "note": f"«{t.name}»",
                "share": total / t.goal if t.goal else 0, "items": [["check", unit(numbers[u][key]), name(users[u])] for u in top]}, about=top)
        t.results_for = last
        sent += 1
    await session.commit()
    return sent
