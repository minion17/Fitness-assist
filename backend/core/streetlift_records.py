"""Comparable records for canonical strict pull-ups and parallel-bar dips.

Total recorded load is body mass plus external weight at an identical rep
count. It is a journal metric, not an estimate of one-rep maximum or tissue
force. Strict unweighted maximum repetitions remain a separate metric.
"""
from math import isfinite

STREETLIFT_IDS = {"Pullups", "Parallel_Bar_Dip"}


def valid_mass(value, low, high):
    return isinstance(value, (float, int)) and not isinstance(value, bool) and isfinite(value) and low <= value <= high


def streetlift_metric(row):
    reps = row.get("reps")
    weight = row.get("weight_kg")
    if (not isinstance(reps, int) or isinstance(reps, bool) or not 1 <= reps <= 500
            or row.get("duration_seconds") is not None or row.get("assistance")
            or not valid_mass(weight, 0, 500)):
        return None
    if weight == 0:
        return ("reps", 0), reps
    bodyweight = row.get("bodyweight_kg")
    if not valid_mass(bodyweight, 30, 300):
        return None
    # Report at the same precision as the user-entered weight measurement.
    return ("total_load", reps), round(float(bodyweight + weight), 1)


def streetlift_bests(rows):
    best = {}
    for row in rows:
        metric = streetlift_metric(row)
        if metric is not None:
            key, value = metric
            best[key] = max(best.get(key, 0), value)
    return best


def has_new_streetlift_pr(old, new):
    return any(key in old and value > old[key] for key, value in new.items())


def streetlift_record(current, history):
    metric = streetlift_metric(current)
    if metric is None:
        return None
    key, value = metric
    old = streetlift_bests(history).get(key)
    if old is None or value <= old:
        return None
    result = {"kind": key[0], "value": value, "previous": old}
    if key[0] == "total_load":
        result.update(reps=key[1], added_weight_kg=float(current["weight_kg"]), bodyweight_kg=float(current["bodyweight_kg"]))
    return result
