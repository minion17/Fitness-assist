"""Read-only first-week selection from confirmed inventory, not a medical plan."""
from types import SimpleNamespace as Obj

from backend.core.plan import build
from backend.core.programs import ALWAYS_AVAILABLE, estimate_day_minutes

GOALS = {
    "lose_fat": ("Снизить долю жира", "maintenance", "Силовая работа без обязательных коротких пауз."),
    "gain_muscle": ("Набрать мышцы", "muscle_gain", "Повторяемые рабочие упражнения с запасом."),
    "maintain": ("Поддерживать форму", "maintenance", "Не требуется прибавлять вес каждую неделю."),
    "recompose": ("Снизить долю жира и набрать мышцы", "maintenance", "Оцениваем форму и силу отдельно, без обещания результата."),
}

BENCH = "Barbell_Bench_Press_-_Medium_Grip"
SQUAT = "Barbell_Squat"
DEADLIFT = "Barbell_Deadlift"
ASSISTED = "Band_Assisted_Pull-Up"
PULLUPS = "Pullups"
DIPS = "Parallel_Bar_Dip"
PRIORITIES = {
    "none": ([], set()),
    "bench": ([BENCH], {"Штанга", "Стойки", "Скамья"}),
    "powerlifting": ([SQUAT, BENCH, DEADLIFT], {"Штанга", "Стойки", "Скамья"}),
    "first_pullup": ([ASSISTED], {"Турник", "Резина"}),
    "pullups": ([PULLUPS], {"Турник"}),
    "dips": ([DIPS], {"Брусья"}),
}
EQUIPMENT = {
    "Коврик", "Собственный вес", "Гантели", "Гантель", "Гиря", "Гири", "Скамья",
    "Штанга", "Стойки", "EZ-гриф", "Турник", "Брусья", "Резина", "Эспандер",
    "Блок", "Тренажёр", "Римский стул",
}


class IntentError(ValueError):
    """The given constraints cannot be safely satisfied."""


def build_preview(profile, exercises, *, goal: str, priority: str, equipment: set[str]) -> dict:
    if goal not in GOALS or priority not in PRIORITIES or equipment - EQUIPMENT:
        raise IntentError("Проверь цель и оборудование")
    if getattr(profile, "injury", None) not in (None, "", "none"):
        raise IntentError("При указанной травме эта версия не подбирает план автоматически")
    selected = list(profile.training_days or [])
    count = len(selected) or profile.sessions_per_week or 3
    if not 2 <= count <= 4 or len(set(selected)) != len(selected):
        raise IntentError("Для первого плана выбери от 2 до 4 разных тренировочных дней")
    minutes = profile.session_minutes or 45
    if minutes < 15:
        raise IntentError("Для первого плана укажи хотя бы 15 минут на занятие")

    label, base_goal, reason = GOALS[goal]
    ids, required = PRIORITIES[priority]
    have = equipment | ALWAYS_AVAILABLE
    missing = required - have
    if missing:
        raise IntentError("Для выбранного приоритета нужно: " + ", ".join(sorted(missing)))
    pool = {}
    anchor_by_source = {}
    for e in exercises:
        needs = set(e.equipment or [])
        sid = getattr(e, "source_id", None)
        if e.owner_user_id is not None or e.category != "strength" or needs - have:
            continue
        if not needs and not getattr(e, "is_bodyweight", False):
            continue
        if sid == ASSISTED and "Резина" not in have:
            continue
        if priority == "first_pullup" and sid != ASSISTED and (
            "pull-up" in str(sid).lower() or "pullup" in str(sid).lower() or
            ("подтягив" in e.name.lower() and sid != "Inverted_Row")
        ):
            continue
        pool[e.id] = e
        if sid and sid not in anchor_by_source:
            anchor_by_source[sid] = e
    if set(ids) - anchor_by_source.keys():
        raise IntentError("Для выбранного приоритета нет подходящего упражнения в каталоге")

    p = Obj(experience=profile.experience, injury=None, training_days=selected,
            sessions_per_week=count, session_minutes=minutes, goal=base_goal, focus=[])
    week = build(p, list(pool.values()), exact_equipment=have)
    if len(week["days"]) != count:
        raise IntentError("Для всех выбранных дней не хватает упражнений с этим инвентарём. Уточни оборудование или число дней.")

    anchors = [[] for _ in range(count)]
    if len(ids) == 1:
        anchors[0].append(ids[0])
        anchors[2 if count >= 3 else 1].append(ids[0])
    elif priority == "powerlifting":
        for i, sid in enumerate(ids):
            anchors[i % count].append(sid)
    all_anchor_ids = {anchor_by_source[sid].id for sid in ids}
    results = []
    for index, day in enumerate(week["days"]):
        items = []
        for sid in anchors[index]:
            e = anchor_by_source[sid]
            reps = "5-8" if sid in (ASSISTED,PULLUPS,DIPS) else "6-8"
            items.append(dict(exercise_id=e.id, source_id=sid, name=e.name, sets=2,
                              reps=reps, rest_seconds=120, priority=True))
        for item in day["exercises"]:
            e = pool[item["exercise_id"]]
            if e.id in all_anchor_ids:
                continue
            items.append({**item, "source_id":e.source_id, "name":e.name, "priority":False})

        def estimate():
            return estimate_day_minutes(Obj(items=[Obj(**item) for item in items]))
        while len(items) > max(2, len(anchors[index])) and estimate() > minutes:
            items.pop()
        if len(items) < 2 or estimate() > minutes:
            raise IntentError("План не помещается в это время с выбранным приоритетом")
        results.append({"name":day["name"], "estimated_minutes":estimate(), "exercises":items})
    return {"goal":goal, "goal_label":label, "priority":priority,
            "explanation":reason, "days":results}
