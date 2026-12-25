"""Forecast only remaining assignments, never fabricate performed work."""
from datetime import date
from backend.core.training_phases import apply_phase, phase_for
from backend.core.training_quality import calendar_quality


def remaining_calendar(days, rounds, phases, completed_by_day, schedule, today, next_date, catalog):
    counts={d["id"]:max(0,min(rounds,completed_by_day.get(d["id"],0))) for d in days}
    result={"completed_sessions":sum(counts.values()),"planned_sessions":len(days)*rounds,"weeks":[]}
    if not schedule or not next_date:
        return result
    pending=[]
    for number in range(1,rounds+1):
        phase=phase_for(phases,number)
        for d in days:
            if counts[d["id"]]>=number:
                continue
            pending.append({"exercises":apply_phase(d["exercises"],phase),
                            "forecast_round":number,"forecast_phase_label":phase["label"] if phase else None})
    if not pending:
        return result
    # Use the assignment layer's next eligible date, including explicit
    # deferrals, but retain idle windows from today's date. Never repay debt.
    start=max(today,date.fromisoformat(next_date))
    configured={**schedule,"not_before":max(start,date.fromisoformat(schedule["not_before"]) if schedule.get("not_before") else start).isoformat()}
    projection={"days":pending,"cycle_weeks":1,"quality":{"limitations":[]}}
    calendar_quality(projection,configured,today,catalog=catalog)
    result["weeks"]=projection["quality"]["calendar_volume"]
    return result
