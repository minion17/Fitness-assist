"""Carry the previous block's calendar boundary into the next program."""
from datetime import date, timedelta


def next_block_schedule(config, profile_days, count, today, last_completed):
    if config:
        result = dict(config)
    else:
        weekdays = sorted(set(profile_days or ()))
        result = ({"kind":"weekly","weekdays":weekdays}
                  if len(weekdays)==count and all(0<=d<=6 for d in weekdays)
                  else {"kind":"flexible","sessions":count})
    # Calendar convention, not a guarantee of physiological recovery.
    gap = 1 if result["kind"] == "weekly" or result["kind"]=="flexible" and result["sessions"]==4 else 2
    start = max(today, last_completed + timedelta(days=gap)) if last_completed else today
    if result.get("not_before"):
        start = max(start, date.fromisoformat(result["not_before"]))
    if result["kind"]=="flexible" and not result.get("anchor"):
        result["anchor"]=(last_completed or today).isoformat()
    result["not_before"] = start.isoformat()
    return result
