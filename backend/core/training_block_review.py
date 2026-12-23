"""Explain a completed block using logged sets; never mutate the source program."""
from math import isfinite
from backend.core.training_feedback import comparison_gap

BAND = "Band_Assisted_Pull-Up"
SKILL_STAGES={"NEXTLY_Wall_Pushup":"wall","Incline_Push-Up":"incline"}
BODYWEIGHT_PROGRESS = {"NEXTLY_Wall_Pushup","Pushups", "Incline_Push-Up", "Pullups", "Parallel_Bar_Dip"}


def _snapshot(item, event):
    sets = event["sets"]
    if (len(sets) != item["sets"] or sorted(s["number"] for s in sets) != list(range(1,item["sets"]+1))
            or any(s["duration"] is not None or not isinstance(s["reps"], int) or s["reps"] <= 0 for s in sets)):
        return None
    weights = {s["weight"] for s in sets}
    if len(weights) != 1:
        return None
    kg = next(iter(weights))
    if not isinstance(kg, (int,float)) or not isfinite(kg) or not 0 <= kg <= 500:
        return None
    labels = {" ".join((s.get("assistance") or "").casefold().split()) for s in sets}
    if item.get("source_id") == BAND or item.get("source_id") in SKILL_STAGES:
        if kg != 0 or len(labels) != 1 or not next(iter(labels)):
            return None
    elif labels != {""} or (kg == 0 and not (item.get("is_bodyweight") or item.get("source_id") in BODYWEIGHT_PROGRESS)):
        return None
    return {"at": event["at"].isoformat(), "weight_kg": kg, "total_reps": sum(s["reps"] for s in sets),
            "assistance": next(iter(labels)) or None}


def _trend(first,last):
    if not first or not last or first["assistance"] != last["assistance"]:
        return "not_comparable"
    a,b=first,last
    if b["weight_kg"] > a["weight_kg"] and b["total_reps"] >= a["total_reps"]:
        return "more_weight"
    if b["weight_kg"] == a["weight_kg"]:
        return "more_reps" if b["total_reps"]>a["total_reps"] else "fewer_reps" if b["total_reps"]<a["total_reps"] else "stable"
    if b["weight_kg"] < a["weight_kg"] and b["total_reps"] <= a["total_reps"]:
        return "less_weight"
    return "not_comparable"  # a different trade-off, not a strength test


def review_item(item, events, now, decide, *, max_gap_days=7, allow_increase=True):
    draft={k:item.get(k) for k in ("exercise_id","sets","reps","rest_seconds","unit","superset","load_step_kg","notes")}
    draft["unit"]=draft["unit"] or "reps"
    draft["planned_weights"]=None  # stale original prescription is never carried blindly
    history=sorted((e for e in events if e["at"]<=now), key=lambda e:e["at"], reverse=True)
    date_of=lambda e:e["at"].astimezone(now.tzinfo).date()
    # A duplicate daily log must not turn into two progression exposures. Preserve latest even if partial.
    distinct=[]
    seen=set()
    for e in history:
        day=date_of(e)
        if day not in seen:
            distinct.append(e);seen.add(day)
    band=item.get("source_id")==BAND
    skill_stage=SKILL_STAGES.get(item.get("source_id"))
    eligible=(draft["unit"]=="reps" and not draft["superset"] and
              not item.get("ambiguous") and (band or not (set(item.get("equipment") or []) & {"Резина","Эспандер"}))
              and (band or "assist" not in (item.get("source_id") or "").lower()))
    last=_snapshot(item,distinct[0]) if distinct and eligible else None
    first=next((snap for e in reversed(distinct[1:]) if (snap:=_snapshot(item,e))),None) if eligible else None
    trend=_trend(first,last)
    out={"exercise_id":item["exercise_id"],"name":item["name"],"first":first,"last":last,"trend":trend,"draft":draft}
    def done(code,message):
        return {**out,"code":code,"message":message}
    if not eligible:
        return done("not_comparable","Нагрузка этого движения не сравнивается автоматически. Подбери её по ощущениям.")
    if not distinct:
        return done("baseline","Записей нет. Подбери посильную стартовую нагрузку.")
    if not last:
        return done("insufficient","Последняя запись неполная или неоднозначная. Вес не переносим.")
    if (now.date()-date_of(distinct[0])).days>=max_gap_days:
        return done("return","Последняя запись давняя. Используй её как ориентир, начни с посильной нагрузки без автоматической прибавки.")
    prev=distinct[1] if len(distinct)>1 and (date_of(distinct[0])-date_of(distinct[1])).days<max_gap_days else None
    # Recovery signal: repeated completed hard sessions for this exact exercise.
    def hard(e):
        return any(s["effort"]=="hard" for s in e["sets"])
    previous=_snapshot(item,prev) if prev else None
    if previous and (not (band or skill_stage) or previous["assistance"]==last["assistance"]) and hard(distinct[0]) and hard(prev):
        draft["sets"]=max(1,draft["sets"]-1)
        return done("recovery","Два недавних тяжёлых занятия. Предлагаем меньше подходов и посильный вес без автоматической прибавки.")
    recommendation=decide(item["reps"],item["sets"],distinct[:3],now,max_gap_days=max_gap_days,
        load_step_kg=item.get("load_step_kg"),band_assisted=band,
        bodyweight_progression=item.get("source_id") in BODYWEIGHT_PROGRESS,skill_stage=skill_stage,allow_increase=allow_increase)
    if not recommendation:
        return done("not_comparable","Для этого формата повторений нет автоматического расчёта нагрузки.")
    target=recommendation.get("next_target")
    if band or not target:
        return done(recommendation["code"],recommendation["message"])
    kg=target["weight_kg"]
    if kg>last["weight_kg"]:
        same=_snapshot(item,prev) if prev else None
        if (not same or same["weight_kg"]!=last["weight_kg"] or
                not all(s["effort"]=="easy" for e in [distinct[0],prev] for s in e["sets"])):
            draft["planned_weights"]=[last["weight_kg"]]*draft["sets"]
            return done("hold","Пока нет двух сопоставимых лёгких занятий. Оставляем последний рабочий вес.")
    if isinstance(kg,(int,float)) and isfinite(kg) and 0<=kg<=500:
        draft["planned_weights"]=[kg]*draft["sets"]
        # In a new block an equal bodyweight rep recommendation beyond the original range is explicit.
        reps=target.get("reps") or []
        if recommendation["code"] in {"bodyweight","maintain"} and kg==0 and len(reps)==draft["sets"] and len(set(reps))==1:
            draft["reps"]=str(reps[0])
    return done(recommendation["code"],recommendation["message"])


def build_block_review(program, by_day, now, decide, *, completed, reached):
    days=[]
    draft_days=[]
    for day in program["days"]:
        summaries=[]
        exercises=[]
        for item in day["exercises"]:
            history=[e for e in by_day.get(day["id"],[]) if e["exercise_id"]==item["exercise_id"]]
            summary=review_item({**item,"ambiguous":sum(i["exercise_id"]==item["exercise_id"] for i in day["exercises"])!=1},history,now,decide,max_gap_days=comparison_gap(program.get("schedule")),allow_increase=program.get("allow_increase",True))
            exercises.append(summary.pop("draft"))
            summaries.append(summary)
        days.append({"name":day["name"],"exercises":summaries})
        draft_days.append({"name":day["name"],"exercises":exercises})
    draft=None
    if completed and not reached:
        name=program["name"].removesuffix(" · следующий блок")[:175]+" · следующий блок"
        draft={"name":name,"adaptive":True,"cycle_weeks":program["cycle_weeks"],"days":draft_days,
               "schedule":program.get("schedule"),"strength_target":program.get("strength_target")}
    return {"completed":completed,"goal_reached":reached,"days":days,"draft":draft}
