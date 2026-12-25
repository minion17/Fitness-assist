"""Conservative product rules for explicitly reported weekly training load.

No inference from employment, sex, fitness profile or health. Counts are not a
physiological workload score, nor do they predict injury/recovery.
"""
from backend.core.training_quality import ROLE_BY_SOURCE, adaptive_minutes

LOWER_ROLES = {"knee", "hip", "hamstrings", "calves", "glutes"}
ACTIVITY_LABELS = {"running":"бег", "combat":"единоборства", "physical_work":"физическая работа", "other":"другой спорт"}


def apply_reported_load(plan, load):
    """Trim working sets only, before the independent plan audit.

    A typical *active* week/rotation is the scope of the self-report. Prior
    resistance sessions are assumed to be replaced by this plan, not added.
    Never increase the dose from a self-report or remove a movement to meet a
    nominal budget; tell the user when even the practical floor exceeds it.
    """
    if not load:
        return []
    limitations=[]
    days=plan["days"]
    all_items=[item for day in days for item in day["exercises"]]
    hard=load.get("hard_sessions") or {}
    total_hard=sum(hard.values())
    recent_days=load.get("recent_strength_days")
    previous_sets=load.get("recent_working_sets")
    initial=sum(i["sets"] for i in all_items)

    def floor(item):
        return min(item["sets"],2 if item.get("priority") else 1)

    def trim(item):
        if item["sets"]<=floor(item):
            return False
        item["sets"]-=1
        if item.get("planned_weights") is not None:
            item["planned_weights"]=item["planned_weights"][:item["sets"]]
        return True

    # Running alone: avoid gratuitous cuts to unrelated upper-body goals.
    # Mixed strenuous activity: no muscle-specific estimate available.
    # Two hard sessions is a conservative product trigger, not a clinical or
    # research-derived threshold. Preserve every priority exposure.
    if total_hard>=2:
        broad=any(n for kind,n in hard.items() if kind!="running")
        for item in all_items:
            if broad or ROLE_BY_SOURCE.get(item["source_id"]) in LOWER_ROLES:
                trim(item)
        names=", ".join(f"{ACTIVITY_LABELS[k]}: {n}" for k,n in hard.items() if n)
        reduced=initial-sum(i["sets"] for i in all_items)
        region="по всему плану" if broad else "для ног"
        change=f"сокращено {reduced} рабочих подходов {region}" if reduced else "сохранён компактный объём без дополнительного сокращения"
        limitations.append({"code":"concurrent_load","message":
            f"Ты указал тяжёлые занятия вне силового плана за типичную неделю ({names}). Старт: {change} за круг. "
            "Приоритетные движения, интервалы отдыха и исходные рабочие веса сохранены. "
            "Дни и нагрузка другого спорта неизвестны; не совмещай тяжёлые занятия автоматически, уточняй объём по фактическому журналу."})
    if previous_sets is not None:
        before=sum(i["sets"] for i in all_items)
        # Preserve priority sets as long as accessory set count can be reduced.
        ordered=sorted(all_items,key=lambda i:(bool(i.get("priority")),-i["sets"]))
        while sum(i["sets"] for i in all_items)>previous_sets:
            if not any(trim(i) for i in ordered):
                break
        after=sum(i["sets"] for i in all_items)
        if before>previous_sets:
            if after>previous_sets:
                detail=f"Даже компактный круг ({after} подх.) превышает твой прежний объём ({previous_sets} подх.). Уточни частоту или выбери меньший объём вместе с тренером."
            else:
                detail=f"Рабочий объём круга ограничен прежним ({previous_sets} подх.); назначено {after}."
            limitations.append({"code":"strength_history","message":detail+" Это ориентир для старта, не индивидуально измеренный оптимум."})
    if recent_days is not None and len(days)>recent_days:
        if not any(x["code"]=="strength_history" for x in limitations):
            limitations.append({"code":"strength_history","message":
                f"В типичную неделю ранее было {recent_days} силовых занятий. Теперь в круге {len(days)}; если такой ритм непривычен, уточни график и начальный объём перед сохранением."})
        # If prior frequency is the only volume evidence, do not invent a set
        # count. A one-set reduction at each optional movement limits the ramp.
        if previous_sets is None:
            for item in all_items:
                if not item.get("priority"):
                    trim(item)
    for day in days:
        day["estimated_minutes"]=adaptive_minutes(day["exercises"])
    if limitations:
        plan["explanation"]+=" Учтена заявленная внешняя нагрузка и/или недавний силовой объём; это консервативный стартовый ориентир, а не оценка восстановления."
    return limitations
