"""Match actual work to immutable plan slots, never infer duplicate exercises."""
from collections import Counter


def plan_completion(items, sets):
    """Status describes set-slot coverage, not whether the athlete hit target reps.

    New logs provide an explicit plan item. Old clients can only be matched when
    exactly one planned item uses that exercise. Substitution is explicit and
    never treated as the original movement. Duplicate rows count once at most.
    """
    if not items:
        return None
    items = list(items)
    by_id = {item.id: item for item in items}
    counts = Counter(item.exercise_id for item in items)
    by_exercise = {item.exercise_id: item for item in items if counts[item.exercise_id] == 1}
    matched, substituted = set(), set()
    for row in sets:
        ref = getattr(row, 'planned_item_id', None)
        item = by_id.get(ref) if ref is not None else by_exercise.get(row.exercise_id)
        if item is None or not 1 <= row.set_number <= item.sets:
            continue
        timed = item.unit == 'seconds'
        if timed:
            valid = row.duration_seconds is not None and row.duration_seconds > 0 and row.reps is None
        else:
            valid = row.reps is not None and row.reps > 0 and row.duration_seconds is None
        if not valid:
            continue
        slot = (item.id, row.set_number)
        if row.exercise_id == item.exercise_id:
            matched.add(slot)
        elif ref is not None:
            substituted.add(slot)
    substituted -= matched
    total = sum(item.sets for item in items)
    status = 'complete' if len(matched) == total else 'substituted' if len(matched | substituted) == total else 'partial'
    return {'status': status, 'planned_sets': total, 'matched_sets': len(matched), 'substituted_sets': len(substituted)}


def completion_rows(days, logs):
    items_by_day = {d.id: d.items for d in days}
    for log in logs:
        if not log.sets or log.program_day_id not in items_by_day:
            continue
        from backend.core.training_phases import snapshot_items
        snapshot=getattr(log,'plan_snapshot',None)
        items=snapshot_items(snapshot) if snapshot is not None else items_by_day[log.program_day_id]
        dose = plan_completion(items, log.sets)
        yield log.program_day_id, log.completed_at, dose['status'] if dose else 'partial', getattr(log,'planned_round',None)
