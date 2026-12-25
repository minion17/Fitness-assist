"""Observed elapsed session time, not measured active work or physiological guidance.

Only recent, completed, live player sessions with an immutable comparable dose
enter this descriptive history. Bounds and sample size are conservative product
policies, not clinical or exercise-science thresholds.
"""
from datetime import timedelta
from math import floor
from statistics import median

from backend.core.training_completion import plan_completion
from backend.core.training_phases import snapshot_items


def _signature(items):
    # model_items' historical snapshot does not include supersets, so do not
    # compare a superset prescription to those old snapshots.
    if not items or any(i.get('superset') is not None or not all(k in i for k in ('exercise_id','sets','reps','unit','rest_seconds')) for i in items):
        return None
    return tuple((i['exercise_id'], i['sets'], i['reps'], i.get('unit','reps'),
                  i['rest_seconds']) for i in items)


def duration_history(items, logs, now):
    """Last elapsed duration; median and observed range only after 3 of up to 6
    eligible sessions in 90 days. No extrapolation to another day or dose.
    """
    signature = _signature(items)
    if signature is None:
        return None
    eligible = []
    for log in logs:
        start, end = log.started_at, log.completed_at
        if log.after or not start or not end or not start.tzinfo or not end.tzinfo:
            continue
        if not now-timedelta(days=90) <= end <= now:
            continue
        # UTC difference also handles the repeated/skipped hour at DST changes.
        minutes = (end.timestamp()-start.timestamp())/60
        if not 1 <= minutes <= 360 or _signature(log.plan_snapshot) != signature:
            continue
        dose = plan_completion(snapshot_items(log.plan_snapshot),log.sets)
        # Extra/duplicate work is not comparable even if all assigned slots exist.
        if not dose or dose['status']!='complete' or len(log.sets)!=dose['planned_sets']:
            continue
        eligible.append((end.timestamp(), minutes))
    values = [minutes for _,minutes in sorted(eligible,reverse=True)[:6]]
    if not values:
        return None
    def rounded(x):
        return floor(x+0.5)
    result={'sample_count':len(values),'last_minutes':rounded(values[0])}
    if len(values)>=3:
        result.update(median_minutes=rounded(median(values)),min_minutes=rounded(min(values)),max_minutes=rounded(max(values)))
    return result
