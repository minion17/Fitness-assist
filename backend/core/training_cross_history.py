"""Comparable older exposure from a different verified assignment.

No inference of roles/loads from a current template when an immutable snapshot
is missing. We only supplement a single complete new local observation;
different time/rest/role/superset/rep/load prescriptions stay separate.
"""
KEYS=("exercise_id","sets","reps","unit","rest_seconds","superset","notes","planned_weights")


def local_observation_allows_cross(events,count):
    if len(events)!=1:
        return False
    sets=events[0]["sets"]
    return (len(sets)==count and sorted(s["number"] for s in sets)==list(range(1,count+1))
            and all(s["duration"] is None and s["reps"] and s["reps"]>0 and s["effort"]!="hard" for s in sets))


def comparable_cross_history(prescription,logs,before):
    result=[]
    for log in sorted(logs, key=lambda x:x.completed_at or before, reverse=True):
        if not log.completed_at or log.completed_at>=before or not log.plan_snapshot:
            continue
        # One identifiable slot only, with all comparable fields frozen.
        candidates=[x for x in log.plan_snapshot if x["exercise_id"]==prescription["exercise_id"]]
        if len(candidates)!=1:
            continue
        snapshot=candidates[0]
        if not all(k in snapshot and k in prescription and snapshot[k]==prescription[k] for k in KEYS):
            continue
        slot=snapshot["planned_item_id"]
        sets=[dict(number=x.set_number,reps=x.reps,duration=x.duration_seconds,weight=x.weight_kg,
                   assistance=x.assistance,effort="hard" if log.effort=="hard" else x.effort)
              for x in log.sets if x.planned_item_id==slot and x.exercise_id==prescription["exercise_id"]]
        event=dict(at=log.completed_at,bodyweight_kg=getattr(log,"bodyweight_kg",None),
                   prescribed_count=snapshot["sets"],prescribed_reps=snapshot["reps"],sets=sets)
        if local_observation_allows_cross([event],snapshot["sets"]):
            result.append(event)
        else:
            # An exact, later prescription with missing sets or hard effort
            # breaks the comparable streak; don't borrow an older easy day.
            break
    return sorted(result,key=lambda e:e["at"],reverse=True)
