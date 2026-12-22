"""Build a finite strength block from confirmed inventory and the existing catalog."""
from math import ceil
import re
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
PUSHUPS = "Pushups"
INCLINE = "Incline_Push-Up"
WALL = "NEXTLY_Wall_Pushup"
BENCHMARK_KEYS = {BENCH:"bench", SQUAT:"squat", DEADLIFT:"deadlift", PULLUPS:"pullups",
                  ASSISTED:"pullups", DIPS:"dips", PUSHUPS:"pushups"}
PRIORITIES = {
    "none": ([], set()),
    "bench": ([BENCH], {"Штанга", "Стойки", "Скамья"}),
    "squat": ([SQUAT], {"Штанга", "Стойки"}),
    "deadlift": ([DEADLIFT], {"Штанга"}),
    "powerlifting": ([SQUAT, BENCH, DEADLIFT], {"Штанга", "Стойки", "Скамья"}),
    "first_pullup": ([ASSISTED], {"Турник", "Резина"}),
    "pullups": ([PULLUPS], {"Турник"}),
    "pushups": ([PUSHUPS], set()),
    "dips": ([DIPS], {"Брусья"}),
    "streetlifting": ([PULLUPS, DIPS], {"Турник", "Брусья"}),
}
EQUIPMENT = {
    "Коврик", "Собственный вес", "Гантели", "Гантель", "Гиря", "Гири", "Скамья",
    "Штанга", "Стойки", "EZ-гриф", "Турник", "Брусья", "Резина", "Эспандер",
    "Блок", "Тренажёр", "Римский стул",
}

# Product defaults, not a list of exercises copied from a third-party plan.
FOUNDATIONS = {
    SQUAT, BENCH, DEADLIFT, PULLUPS, DIPS, "Goblet_Squat", "Bodyweight_Squat", "Pushups",
    "Bent_Over_Barbell_Row", "One-Arm_Dumbbell_Row", "Inverted_Row", "Seated_Cable_Rows",
    "Wide-Grip_Lat_Pulldown", "Romanian_Deadlift", "Dumbbell_Bench_Press", "Leg_Press",
    "Glute_Bridge", "Leverage_Chest_Press", "Dumbbell_Shoulder_Press", "Dumbbell_Lunges", "Plank", "Crunches", "Dead_Bug", "One-Arm_Kettlebell_Row", "Stiff-Legged_Dumbbell_Deadlift", "Lying_Leg_Curls", "Seated_Leg_Curl", "Bent_Over_Two-Dumbbell_Row", "Bent_Over_Two-Dumbbell_Row_With_Palms_In", "Standing_Dumbbell_Press", "Standing_Alternating_Dumbbell_Press", "Barbell_Shoulder_Press", "Single_Leg_Glute_Bridge", "Dumbbell_Floor_Press", "One-Arm_Kettlebell_Floor_Press", "Band_Pull_Apart", "Band_Good_Morning", "Squats_-_With_Bands", "Hip_Lift_with_Band",
}
NOT_DEFAULT = {"Jefferson_Squats", "Dumbbell_Clean", "One_Leg_Barbell_Squat", "Plyo_Kettlebell_Pushups"}


class IntentError(ValueError):
    """The given constraints cannot be safely satisfied."""


def build_preview(profile, exercises, *, goal: str, priority: str, equipment: set[str], cycle_weeks: int = 8, barbell_step_kg: float | None = None,
                  target_reps: int | None = None, target_weight_kg: float | None = None, benchmarks: dict | None = None, session_count: int | None = None) -> dict:
    if goal not in GOALS or priority not in PRIORITIES or equipment - EQUIPMENT:
        raise IntentError("Проверь цель и оборудование")
    if cycle_weeks not in (4, 8, 12) or (barbell_step_kg is not None and (
        not 0.5 <= barbell_step_kg <= 5 or "Штанга" not in equipment
    )):
        raise IntentError("Проверь длительность цикла и доступный шаг штанги")
    if getattr(profile, "injury", None) not in (None, "", "none"):
        raise IntentError("При указанной травме эта версия не подбирает план автоматически")
    selected = [] if session_count is not None else list(profile.training_days or [])
    count = session_count if session_count is not None else len(selected) or profile.sessions_per_week or 3
    if not 2 <= count <= 4 or len(set(selected)) != len(selected):
        raise IntentError("Для первого плана выбери от 2 до 4 разных тренировочных дней")
    minutes = profile.session_minutes or 45
    if minutes < 15:
        raise IntentError("Для первого плана укажи хотя бы 15 минут на занятие")

    benchmarks = benchmarks or {}
    label, base_goal, reason = GOALS[goal]
    ids, required = PRIORITIES[priority]
    if target_reps is not None or target_weight_kg is not None:
        if priority not in {"bench", "squat", "deadlift", "pullups", "pushups", "dips"} or target_reps is None or not 1 <= target_reps <= 30:
            raise IntentError("Укажи число повторов для отдельного силового движения")
        if priority in {"bench", "squat", "deadlift"} and not (target_weight_kg and 0 < target_weight_kg <= 500):
            raise IntentError("Укажи вес для силовой цели")
        if priority in {"pullups", "pushups", "dips"} and target_weight_kg not in (None, 0):
            raise IntentError("В этой цели считаются повторы с собственным весом")
    ids = list(ids)
    anchor_for_target = ids[0] if len(ids) == 1 else None
    if PULLUPS in ids and (benchmarks.get("pullups", {}).get("reps") == 0 or
                           benchmarks.get("pullups", {}).get("mode") == "band"):
        ids[ids.index(PULLUPS)] = ASSISTED
        required = required | {"Резина"}
    for sid in (PUSHUPS, DIPS):
        if sid in ids and benchmarks.get(BENCHMARK_KEYS[sid], {}).get("reps") == 0:
            ids[ids.index(sid)] = WALL
    have = equipment | ALWAYS_AVAILABLE
    missing = required - have
    if missing:
        raise IntentError("Для выбранного приоритета нужно: " + ", ".join(sorted(missing)))
    pool = {}
    anchor_by_source = {}
    for e in exercises:
        needs = set(e.equipment or [])
        sid = getattr(e, "source_id", None)
        name = e.name.lower().replace("ё", "е")
        if sid in NOT_DEFAULT:
            continue
        # Guard against known ambiguous/mistranslated equipment tags in the general catalog.
        name_requires = ((r"гантел", {"Гантели", "Гантель"}), (r"гир[яьиюе]", {"Гиря", "Гири"}),
                         (r"скамь|скамье|скамьи", {"Скамья"}), (r"штанг", {"Штанга"}),
                         (r"ez-гриф|изогнут.*гриф", {"EZ-гриф"}), (r"блок|кроссовер", {"Блок"}),
                         (r"тренаж", {"Тренажёр"}), (r"брусь", {"Брусья"}))
        if any(re.search(pattern,name) and not (options & have) for pattern, options in name_requires):
            continue
        if sid in {"Dumbbell_Bench_Press", "Dumbbell_Bench_Press_with_Neutral_Grip"} and "Скамья" not in have:
            continue
        if re.search(r"т-гриф|тренажере смита|в смите|двух гирь|двумя гирями|турецкий|рывок|толчок|швунг|взятие.*на грудь|за голову|руль|стойке на руках|трэп-гриф|v-рукоят|изогнут.*штанг|антигравитац|рывковым хватом|с полотенцем|на степ|подбородку|подъ[её]м плеч со штангой",name):
            continue
        if WALL in ids and sid != WALL and ("отжиман" in name or sid == PUSHUPS):
            continue
        if sid == WALL and WALL not in ids:
            continue
        if "штанга" in {x.lower() for x in needs}:
            if "присед" in name and "Стойки" not in have:
                continue
            if ("жим штанги лежа" in name or sid == BENCH) and not {"Стойки", "Скамья"} <= have:
                continue
        if BENCH in ids and sid != BENCH and "жим штанги лежа" in name:
            continue
        if e.owner_user_id is not None or e.category != "strength" or needs - have:
            continue
        if not needs and not getattr(e, "is_bodyweight", False):
            continue
        if sid == ASSISTED and "Резина" not in have:
            continue
        if ASSISTED in ids and sid != ASSISTED and (
            "pull-up" in str(sid).lower() or "pullup" in str(sid).lower() or
            ("подтягив" in e.name.lower() and sid != "Inverted_Row")
        ):
            continue
        pool[e.id] = e
        if sid and sid not in anchor_by_source:
            anchor_by_source[sid] = e
    if WALL in ids and WALL not in anchor_by_source:
        raise IntentError("В каталоге нет облегчённых отжиманий для старта с нуля")
    if set(ids) - anchor_by_source.keys():
        raise IntentError("Для выбранного приоритета нет подходящего упражнения в каталоге")

    if priority == "powerlifting":
        return _powerlifting_preview(profile, anchor_by_source, count, minutes, goal, label, reason,
                                    cycle_weeks, benchmarks, barbell_step_kg)

    p = Obj(experience=profile.experience, injury=None, training_days=selected,
            sessions_per_week=count, session_minutes=minutes, goal=base_goal, focus=list(getattr(profile, "focus", None) or []))
    week = build(p, list(pool.values()), exact_equipment=have, foundation_ids=FOUNDATIONS)
    if len(week["days"]) != count:
        raise IntentError("Для всех выбранных дней не хватает упражнений с этим инвентарём. Уточни оборудование или число дней.")

    anchors = [[] for _ in range(count)]
    if len(ids) == 1:
        anchors[0].append(ids[0])
        anchors[2 if count >= 3 else 1].append(ids[0])
    elif priority == "powerlifting":
        for i, sid in enumerate(ids):
            anchors[i % count].append(sid)
        # A second bench exposure is a distinct, lower-volume slot where the split permits it.
        if count >= 3:
            anchors[-1].append(BENCH)
    elif priority == "streetlifting":
        anchors[0].extend(ids)
        anchors[-1].extend(ids)
    exposures = {}
    all_anchor_ids = {anchor_by_source[sid].id for sid in ids}
    results = []
    for index, day in enumerate(week["days"]):
        items = []
        for sid in anchors[index]:
            e = anchor_by_source[sid]
            light = exposures.get(sid, 0) > 0
            exposures[sid] = exposures.get(sid, 0) + 1
            barbell = sid in {BENCH, SQUAT, DEADLIFT}
            if sid in {ASSISTED, INCLINE, WALL}:
                sets, reps = (2, "5-8") if not light else (1, "5-8")
            elif barbell:
                sets, reps = (2, "8-10") if light else (3, "5-8")
            else:
                sets, reps = (2, "5-8") if light else (3, "5-8")
            baseline = benchmarks.get(BENCHMARK_KEYS.get(sid, "")) or {}
            recent_reps = baseline.get("reps")
            recent_kg = baseline.get("weight_kg")
            planned_weights = None
            if barbell and recent_kg and recent_reps and recent_reps >= 3:
                # Conservative starting suggestion, not an estimated max. Never exceed a reported working set.
                ratio = (0.75 if light else 0.90) * min(1, recent_reps / (8 if light else 5))
                step = barbell_step_kg
                start = recent_kg - ceil(recent_kg * (1 - ratio) / step) * step if step else None
                if start is not None and start > 0:
                    planned_weights = [round(start, 2)] * sets
            if sid in {PULLUPS, DIPS} and recent_reps and recent_kg and baseline.get("mode") == "weighted":
                # Reuse only the known load on the work day, with spare reps. No guessed plates.
                if not light and recent_reps >= 7:
                    planned_weights = [recent_kg] * sets
                    reps = f"3-{min(recent_reps - 2, 8)}"
                elif light:
                    reps = "3-5"
            elif sid in {PUSHUPS, PULLUPS, DIPS} and recent_reps:
                high = max(1, min(15, recent_reps - 2))
                low = max(1, high - (2 if light else 1))
                reps = f"{low}-{high}" if low != high else str(high)
            items.append(dict(exercise_id=e.id, source_id=sid, name=e.name, sets=sets,
                              reps=reps, rest_seconds=120 if light else 180, priority=True,
                              emphasis="light" if light else "work",
                              load_step_kg=barbell_step_kg if barbell else None, planned_weights=planned_weights))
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
        results.append({"name": ("Силовая "+chr(65+index)) if priority in {"powerlifting","streetlifting"} else day["name"], "estimated_minutes":estimate(), "exercises":items})
    target = (dict(exercise_id=anchor_by_source[ids[0]].id, reps=target_reps,
                   weight_kg=target_weight_kg or 0) if target_reps is not None and anchor_for_target in ids else None)
    if priority == "first_pullup":
        strict = next((e for e in exercises if getattr(e, "source_id", None) == PULLUPS and e.owner_user_id is None
                       and not (set(e.equipment or []) - have)), None)
        if strict is None:
            raise IntentError("Не найдена карточка самостоятельных подтягиваний")
        target = dict(exercise_id=strict.id, reps=1, weight_kg=0)
    if not equipment & {"Турник","Брусья","Гантели","Гантель","Гиря","Гири","Штанга","Резина","Эспандер","Блок","Тренажёр"}:
        reason += " Без инвентаря возможности нагрузить спину ограничены: для полноценной тяги пригодится резинка или турник."
    if INCLINE in ids or WALL in ids or ASSISTED in ids:
        reason += " Начинаем с облегчённого варианта и фиксируем первый рабочий подход."
    return {"strength_target":target,"goal":goal, "goal_label":label, "priority":priority,
            "explanation":reason, "cycle_weeks": cycle_weeks, "days":results}


def _powerlifting_preview(profile, by_source, count, minutes, goal, label, reason, cycle_weeks, benchmarks, step):
    """Specificity-first microcycle. Each slot has an explicit movement role; no generic muscle-slot filler."""
    # 2/3/4 sessions are different schedules, not a random reordering of the bodybuilding split.
    # On four sessions, squat/bench/deadlift have separate work days; lower-fatigue practice repeats squat and bench.
    slot_map = {
        2: [("Присед + жим", [(SQUAT,"work"),(BENCH,"work")], [("Plank","Корпус: устойчивость в приседе")]),
            ("Становая + жим объём", [(DEADLIFT,"work"),(BENCH,"light")], [("Bent_Over_Barbell_Row","Верх спины: контроль положения штанги")])],
        3: [("Присед + техника жима", [(SQUAT,"work"),(BENCH,"light")], [("Plank","Корпус: устойчивость в приседе")]),
            ("Становая + жим", [(DEADLIFT,"work"),(BENCH,"work")], [("Bent_Over_Barbell_Row","Верх спины: контроль положения штанги")]),
            ("Присед техника + жим объём", [(SQUAT,"light"),(BENCH,"volume")], [("Lying_Leg_Curls","Задняя поверхность бедра"),("Dead_Bug","Устойчивость корпуса")])],
        4: [("Присед · силовой день", [(SQUAT,"work")], [("Lying_Leg_Curls","Задняя поверхность бедра"),("Stiff-Legged_Barbell_Deadlift","Задняя цепь, умеренно"),("Plank","Корпус: устойчивость в приседе")]),
            ("Жим · силовой день", [(BENCH,"work")], [("Bent_Over_Barbell_Row","Верх спины: стабильность на скамье"),("Close-Grip_Barbell_Bench_Press","Трицепс: вспомогательный жим")]),
            ("Становая + техника приседа", [(DEADLIFT,"work"),(SQUAT,"light")], [("Dead_Bug","Корпус: контроль положения таза")]),
            ("Жим · объём", [(BENCH,"volume")], [("Bent_Over_Barbell_Row","Верх спины: стабильность на скамье"),("Close-Grip_Barbell_Bench_Press","Трицепс: вспомогательный жим")])]
    }
    level = getattr(profile,"experience",None) or "beginner"
    def estimate(items):
        return estimate_day_minutes(Obj(items=[Obj(**item) for item in items]))
    result=[]
    for name, main, extras in slot_map[count]:
        items=[]
        for sid, emphasis in main:
            e=by_source[sid]
            if emphasis=="work":
                sets,reps,ratio,denom,role=(3 if level!="beginner" else 2),"4-6",0.90,5,"Основное движение: устойчивые рабочие подходы"
            elif emphasis=="light":
                sets,reps,ratio,denom,role=2,"5-6",0.70,6,"Техника: легче рабочего дня, сохраняй запас"
            else:
                sets,reps,ratio,denom,role=3 if level!="beginner" else 2,"6-8",0.75,8,"Объём: больше повторов при меньшей нагрузке"
            b=benchmarks.get(BENCHMARK_KEYS[sid],{})
            kg,n=b.get("weight_kg"),b.get("reps")
            weights=None
            if kg and n and n>=3 and step:
                start=kg-ceil(kg*(1-ratio*min(1,n/denom))/step)*step
                if start>0: weights=[round(start,2)]*sets
            items.append(dict(exercise_id=e.id,source_id=sid,name=e.name,sets=sets,reps=reps,rest_seconds=180,
                              priority=True,emphasis=emphasis,role=role,notes=role,
                              load_step_kg=step,planned_weights=weights))
        if estimate(items)>minutes:
            raise IntentError("На основные движения троеборья с полноценным отдыхом не хватает выбранной длительности")
        # Accessories are optional and role-bound; a short session always preserves the competition movements.
        for sid,role in extras:
            e=by_source.get(sid)
            if e is None or (level=="beginner" and e.difficulty not in ("beginner",)):
                continue
            if sid=="Stiff-Legged_Barbell_Deadlift" and any(i["source_id"]=="Lying_Leg_Curls" for i in items):
                continue
            accessory=dict(exercise_id=e.id,source_id=sid,name=e.name,sets=2,reps="8-12",
                           rest_seconds=90,priority=False,role=role,notes=role)
            if sid=="Plank": accessory.update(reps="20-30 сек",unit="seconds")
            if estimate(items+[accessory])<=minutes:
                items.append(accessory)
        result.append(dict(name=name,estimated_minutes=estimate(items),exercises=items))
    return dict(strength_target=None,goal=goal,goal_label=label,priority="powerlifting",cycle_weeks=cycle_weeks,
                explanation=reason+" Троеборье: соревновательные движения первыми; техника и объём отделены от силового дня. Подсобка выбрана по её роли и доступному времени, без обязательной работы до отказа.",days=result)
