"""Calendar suggestions are independent of completed training slots."""
from datetime import date, timedelta


def schedule_slots(config):
    if config["kind"] == "2_2":
        return 2  # A/B rotates over two work/rest cycles
    if config["kind"] == "weekly":
        return len(config["weekdays"])
    return config["sessions"]


def upcoming_dates(config, today, count, *, last_completed=None):
    kind = config["kind"]
    # Calendar suggestions, not a guarantee of recovery. Weekly days are explicitly chosen.
    gap = 1 if kind == "weekly" or kind=="flexible" and config["sessions"]==4 else 2
    start = max(today, last_completed + timedelta(days=gap)) if last_completed else today
    if config.get("not_before"):
        start = max(start, date.fromisoformat(config["not_before"]))
    anchor = date.fromisoformat(config["anchor"]) if config.get("anchor") and kind in ("2_2","7_7","flexible") else None
    if kind=="flexible" and anchor is None:
        # Compatibility for old, unanchored saved plans. New plans persist the start.
        anchor=last_completed or today
    if anchor:
        start = max(start, anchor)
    found = []
    while len(found) < count:
        if kind == "flexible":
            offsets={2:(0,3),3:(0,2,4),4:(0,2,4,6)}[config["sessions"]]
            allowed=(start-anchor).days%7 in offsets
        elif kind == "weekly":
            allowed = start.weekday() in config["weekdays"]
        elif kind == "2_2":
            allowed = (start - anchor).days % 4 == 0
        else:
            offsets = {2: (0, 3), 3: (0, 3, 6), 4: (0, 2, 4, 6)}[config["sessions"]]
            allowed = (start - anchor).days % 14 in offsets
        if allowed:
            found.append(start)
        start += timedelta(days=gap if allowed else 1)
    return found


def cycle_progress(day_ids, rounds, log_rows, tz):
    """Chronological (day_id, completed_at) rows with at least one set."""
    counts = dict.fromkeys(day_ids, 0)
    dates = set()
    last = None
    for day_id, at in log_rows:
        local = at.astimezone(tz).date()
        last = max(last, local) if last else local
        if local not in dates and counts[day_id] < rounds:
            counts[day_id] += 1
            dates.add(local)
    complete = min(counts.values(), default=0)
    next_id = next((i for i, n in counts.items() if n == complete and n < rounds), None)
    return {"weeks": rounds, "completed_rounds": complete, "next_day_id": next_id, "completed_by_day": counts}, last


async def stored_cycle(session, user, program, now):
    from sqlalchemy import select
    from backend.database.models import ProgramDay, WorkoutLog, WorkoutSet
    day_ids = list((await session.scalars(select(ProgramDay.id).where(
        ProgramDay.program_id == program.id).order_by(ProgramDay.day_order))).all())
    logs = (await session.execute(select(WorkoutLog.program_day_id, WorkoutLog.completed_at).where(
        WorkoutLog.user_id == user.id, WorkoutLog.program_day_id.in_(day_ids),
        WorkoutLog.completed_at <= now,
        select(WorkoutSet.id).where(WorkoutSet.workout_log_id == WorkoutLog.id).exists(),
    ).order_by(WorkoutLog.completed_at, WorkoutLog.id))).all()
    return cycle_progress(day_ids, program.cycle_weeks, logs, now.tzinfo)


async def training_due(session, user, profile, now):
    from backend.database.models import Program
    program = await session.get(Program, user.program_id) if user.program_id else None
    if program and program.owner_user_id == user.id and program.cycle_weeks:
        progress, last = await stored_cycle(session, user, program, now)
        if progress["next_day_id"] is None:
            return False
        if program.training_schedule:
            return upcoming_dates(program.training_schedule, now.date(), 1, last_completed=last)[0] == now.date()
    return bool(profile and profile.training_days and now.weekday() in profile.training_days)
