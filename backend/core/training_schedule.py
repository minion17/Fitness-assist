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


def assignment_view(config, state, progress, today, last_completed=None):
    """Calendar placement of the next incomplete prescription, not a completion.

    A saved start (or explicit defer) establishes the earliest pending date.
    Older plans without a saved start are prospective only until changed; no
    historical misses are invented from an old shift anchor.
    """
    state = state or {}
    day_id = progress["next_day_id"]
    if day_id is None:
        return {"status":"completed", "due_date":None, "next_date":None,
                "day_id":None,"round":None,"events":state.get("events", [])}
    start = date.fromisoformat(state["since"]) if state.get("since") else today
    due = upcoming_dates(config,start,1,last_completed=last_completed)[0]
    suggested = upcoming_dates(config,max(today,due),1,last_completed=last_completed)[0]
    return {"status":"missed" if due<today else "due" if due==today else "upcoming",
            "due_date":due.isoformat(),"next_date":suggested.isoformat(),"day_id":day_id,
            "round":progress["completed_by_day"][day_id]+1,"events":state.get("events", [])}


def defer_assignment(config,state,progress,today,last_completed,action,request_id,due,day_id,round_number):
    """Explicitly release one calendar date while retaining its incomplete day/round."""
    from copy import deepcopy
    state=deepcopy(state or {"since":today.isoformat(),"events":[]})
    events=state.setdefault("events",[])
    fingerprint={"action":action,"from":due.isoformat(),"day_id":day_id,"round":round_number}
    previous=next((e for e in events if e.get("request_id")==request_id),None)
    if previous:
        if any(previous.get(k)!=v for k,v in fingerprint.items()):
            raise ValueError("Запрос уже использован для другого назначения")
        return state
    view=assignment_view(config,state,progress,today,last_completed)
    if (view["due_date"],view["day_id"],view["round"]) != (due.isoformat(),day_id,round_number) or due>today:
        raise ValueError("Назначение изменилось или ещё не наступило")
    # Acknowledging an older missed date does not throw away today's slot.
    # An explicit transfer, or skipping today, does move strictly after today.
    earliest=today if action=="skipped" and due<today else today+timedelta(days=1)
    next_date=upcoming_dates(config,earliest,1,last_completed=last_completed)[0]
    events.append({**fingerprint,"request_id":request_id,"recorded_on":today.isoformat(),"to":next_date.isoformat()})
    state.setdefault("started_on",state.get("since",today.isoformat()))
    state["since"]=next_date.isoformat()
    return state


def change_assignment_schedule(old,new,state,progress,today,last_completed):
    """Changing the rhythm never silently deletes an already missed date."""
    from copy import deepcopy
    state=deepcopy(state or {})
    if old==new and state.get("since"):
        return state
    state.setdefault("started_on",state.get("since",today.isoformat()))
    events=state.setdefault("events",[])
    prior=assignment_view(old,state,progress,today,last_completed) if old else None
    state["since"]=today.isoformat()
    current=assignment_view(new,state,progress,today,last_completed)
    if prior and prior["due_date"] and prior["due_date"]!=current["due_date"]:
        events.append({"action":"rescheduled","from":prior["due_date"],"to":current["due_date"],
                       "day_id":prior["day_id"],"round":prior["round"],"recorded_on":today.isoformat()})
    return state


def cycle_progress(day_ids, rounds, log_rows, tz, *, include_dates=False):
    """Chronological (day_id, completed_at, dose_status) rows; legacy callers provide complete rows."""
    counts = dict.fromkeys(day_ids, 0)
    dates = set()
    last = None
    partial = substituted = 0
    for row in log_rows:
        day_id, at = row[:2]
        status = row[2] if len(row) > 2 else 'complete'
        round_number = row[3] if len(row)>3 else None
        local = at.astimezone(tz).date()
        last = max(last, local) if last else local
        if status != 'complete':
            partial += status == 'partial'
            substituted += status == 'substituted'
            continue
        if day_id in counts and local not in dates and counts[day_id] < rounds and (round_number is None or round_number==counts[day_id]+1):
            counts[day_id] += 1
            dates.add(local)
    complete = min(counts.values(), default=0)
    next_id = next((i for i, n in counts.items() if n == complete and n < rounds), None)
    result = {"weeks": rounds, "completed_rounds": complete, "next_day_id": next_id, "completed_by_day": counts}
    if include_dates: result["performed_dates"] = sorted(d.isoformat() for d in dates)
    if partial: result["partial_sessions"] = partial
    if substituted: result["substituted_sessions"] = substituted
    return result, last


async def stored_cycle(session, user, program, now, *, include_dates=False):
    from sqlalchemy import select
    from sqlalchemy.orm import selectinload
    from backend.database.models import ProgramDay, WorkoutLog
    from backend.core.training_completion import completion_rows
    days = (await session.scalars(select(ProgramDay).where(ProgramDay.program_id == program.id)
        .order_by(ProgramDay.day_order).options(selectinload(ProgramDay.items)))).all()
    day_ids = [d.id for d in days]
    logs = (await session.scalars(select(WorkoutLog).where(
        WorkoutLog.user_id == user.id, WorkoutLog.program_day_id.in_(day_ids),
        WorkoutLog.completed_at <= now,
    ).order_by(WorkoutLog.completed_at, WorkoutLog.id).options(selectinload(WorkoutLog.sets)))).all()
    return cycle_progress(day_ids, program.cycle_weeks, completion_rows(days, logs), now.tzinfo, include_dates=include_dates)


async def active_assignment(session,user,now):
    """Shared program-assignment status for bot, not a generic activity count."""
    from backend.database.models import Program
    program=await session.get(Program,user.program_id) if user.program_id else None
    if not program or program.owner_user_id!=user.id or not program.cycle_weeks or not program.training_schedule:
        return None
    progress,last=await stored_cycle(session,user,program,now,include_dates=True)
    view=assignment_view(program.training_schedule,getattr(program,"training_assignment_state",None),progress,now.date(),last)
    view["performed_today"]=now.date().isoformat() in progress["performed_dates"]
    return view


async def training_due(session, user, profile, now):
    from backend.database.models import Program
    program = await session.get(Program, user.program_id) if user.program_id else None
    if program and program.owner_user_id == user.id and program.cycle_weeks:
        progress, last = await stored_cycle(session, user, program, now)
        if progress["next_day_id"] is None:
            return False
        if program.training_schedule:
            view=assignment_view(program.training_schedule, getattr(program,"training_assignment_state",None), progress, now.date(), last)
            return view["next_date"] == now.date().isoformat()
    return bool(profile and profile.training_days and now.weekday() in profile.training_days)
