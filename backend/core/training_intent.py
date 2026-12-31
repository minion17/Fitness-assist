"""Build a finite strength block from confirmed inventory and the existing catalog."""
import re
from types import SimpleNamespace as Obj

from backend.core.adaptive_roles import basic_days, start_barbell_weight, level_for, bodyweight_capacity, SUPPORTED_ROWS
from backend.core.programs import ALWAYS_AVAILABLE
from backend.core.training_quality import adaptive_minutes, audit_plan, annotate_calibration, repair_optional_duplicates
from backend.core.training_phases import phase_plan
from backend.core.training_sport_load import apply_reported_load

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
    "Блок", "Тренажёр", "Римский стул", "Платформа",
}

# Confirmed machine types are mapped to exact catalog movements. A generic
# quantity (even "many") never unlocks a machine the user did not confirm.
MACHINE_SOURCES = {
    "leg_press": {"Leg_Press"},
    "lat_pulldown": {"Wide-Grip_Lat_Pulldown", "Close-Grip_Front_Lat_Pulldown"},
    "seated_row": {"Seated_Cable_Rows"},
    "chest_press": {"Leverage_Chest_Press"},
    "shoulder_press": {"Leverage_Shoulder_Press"},
    "leg_curl_seated": {"Seated_Leg_Curl"},
    "leg_curl_lying": {"Lying_Leg_Curls"},
    "leg_curl_standing": {"Standing_Leg_Curl"},
    "machine_row": {"Leverage_Iso_Row"},
    "crossover": {"Cable_Chest_Press", "Cable_Shoulder_Press", "Cable_Deadlifts", "Triceps_Pushdown", "Cable_One_Arm_Tricep_Extension"},
    "calf_raise": {"Seated_Calf_Raise"},
    "bicep_curl": {"Machine_Bicep_Curl"},
    "leverage_deadlift": {"Leverage_Deadlift"},
}
MACHINE_FLAGS = {"Блок", "Тренажёр"}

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
                  target_reps: int | None = None, target_weight_kg: float | None = None, benchmarks: dict | None = None, session_count: int | None = None, session_minutes: int | None = None, machine_access: dict | None = None, equipment_steps:dict | None = None, athlete_load:dict | None = None) -> dict:
    if goal not in GOALS or priority not in PRIORITIES or equipment - EQUIPMENT:
        raise IntentError("Проверь цель и оборудование")
    allowed_machines = None
    if machine_access is not None:
        level = machine_access.get("level")
        types = machine_access.get("types", [])
        if level not in {"none", "few", "enough", "many"} or not isinstance(types, list) or any(t not in MACHINE_SOURCES for t in types) or len(set(types)) != len(types) or level == "none" and types:
            raise IntentError("Уточни количество и типы тренажёров")
        allowed_machines = set().union(*(MACHINE_SOURCES[t] for t in types))
        # Older catalog entries use both generic tags interchangeably. The
        # allowlist below, not those tags, determines exact availability.
        equipment = (equipment - MACHINE_FLAGS) | (MACHINE_FLAGS if allowed_machines else set())
    equipment_steps=equipment_steps or {}
    step_gear={"dumbbell":{"Гантели","Гантель"},"kettlebell":{"Гиря","Гири"},"machine":MACHINE_FLAGS,"added_weight":{"Турник","Брусья"}}
    if any(k not in step_gear or not isinstance(v,(int,float)) or isinstance(v,bool) or not 0.5<=v<=5 or not step_gear[k]&equipment for k,v in equipment_steps.items()):
        raise IntentError("Уточни доступный шаг сопротивления для выбранного оборудования")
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
    minutes = session_minutes if session_minutes is not None else (profile.session_minutes or 45)
    if minutes < 15:
        raise IntentError("Для первого плана укажи хотя бы 15 минут на занятие")

    exercises = list(exercises)
    benchmarks = benchmarks or {}
    label, _, reason = GOALS[goal]
    if machine_access is not None and machine_access.get("level") != "none" and not allowed_machines:
        reason += " Типы тренажёров не подтверждены: план использует только остальной инвентарь. Уточни доступные тренажёры для расширения выбора."
    ids, required = PRIORITIES[priority]
    if target_reps is not None or target_weight_kg is not None:
        if priority not in {"bench", "squat", "deadlift", "pullups", "pushups", "dips"} or target_reps is None or not 1 <= target_reps <= 30:
            raise IntentError("Укажи число повторов для отдельного силового движения")
        if priority in {"bench", "squat", "deadlift"} and not (target_weight_kg and 0 < target_weight_kg <= 500):
            raise IntentError("Укажи вес для силовой цели")
        if priority in {"pullups", "pushups", "dips"} and target_weight_kg not in (None, 0):
            baseline=benchmarks.get(priority) or {}
            if priority=="pushups" or baseline.get("mode")!="weighted" or not baseline.get("weight_kg") or not baseline.get("reps") or not 0<target_weight_kg<=500:
                raise IntentError("Для цели с дополнительным весом укажи недавний рабочий подход с отягощением")
    ids = list(ids)
    anchor_for_target = ids[0] if len(ids) == 1 else None
    if priority=="streetlifting" and not all((benchmarks.get(k) or {}).get("reps") is not None for k in ("pullups","dips")):
        raise IntentError("Для стритлифтинга укажи текущие чистые подтягивания и брусья (можно 0). Если не знаешь, начни с посильного варианта, без максимального теста.")
    if PULLUPS in ids:
        pull=benchmarks.get("pullups") or {}
        n=pull.get("reps")
        if n is None:
            n={"none":0,"1_5":1,"6_10":6,"gt10":10}.get(getattr(profile,"pullups",None))
        if n is None or n<3 or pull.get("mode")=="band":
            if "Резина" not in equipment:
                raise IntentError("Укажи текущие подтягивания; если меньше 3 или результат неизвестен, для посильного старта нужна Резина.")
            ids[ids.index(PULLUPS)] = ASSISTED
            required = required | {"Резина"}
    for sid in (PUSHUPS,DIPS):
        if sid in ids:
            b=benchmarks.get(BENCHMARK_KEYS[sid]) or {}
            n=b.get("reps")
            if sid==PUSHUPS and b.get("mode") in {"wall","incline"}:
                if b["mode"]=="incline" and n is not None and n>=3:
                    if "Платформа" not in equipment:
                        raise IntentError("Для отжиманий от опоры подтверди, что есть устойчивая опора.")
                    ids[ids.index(sid)]=INCLINE
                    required=required|{"Платформа"}
                else:
                    ids[ids.index(sid)]=WALL
                continue
            if n is None and sid==PUSHUPS:
                n={"lt10":0,"10_20":10,"gt20":20}.get(getattr(profile,"pushups",None))
            if n is None or n<3:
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
        if allowed_machines is not None and (needs & MACHINE_FLAGS or re.search(r"тренаж|блок|кроссовер", name)) and sid not in allowed_machines:
            continue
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
        if "штанга" in {x.lower() for x in needs}:
            if "присед" in name and "Стойки" not in have:
                continue
            if ("жим штанги лежа" in name or sid == BENCH) and not {"Стойки", "Скамья"} <= have:
                continue
        if BENCH in ids and sid != BENCH and "жим штанги лежа" in name:
            continue
        if e.owner_user_id is not None or (e.category != "strength" and not (e.category=="powerlifting" and sid=="Dumbbell_Floor_Press")) or needs - have:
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

    def checked(plan):
        catalog={e.id:e for e in exercises}
        # Equipment steps are explicit user facts, never a universal increment.
        for day in plan['days']:
            for item in day['exercises']:
                sid=item['source_id']; e=catalog[item['exercise_id']]; gear=set(e.equipment or [])
                if sid in {PULLUPS,DIPS} and item.get('planned_weights') and any(item['planned_weights']):
                    item['load_step_kg']=equipment_steps.get('added_weight')
                elif not e.is_bodyweight and item.get('unit','reps')=='reps' and not gear&{'Резина','Эспандер'}:
                    confirmed=barbell_step_kg if 'Штанга' in gear else equipment_steps.get('dumbbell') if gear&{'Гантели','Гантель'} else equipment_steps.get('kettlebell') if gear&{'Гиря','Гири'} else equipment_steps.get('machine') if gear&MACHINE_FLAGS else None
                    if confirmed is not None:
                        item['load_step_kg']=confirmed
                    if priority=='none' and sid in {BENCH,SQUAT,DEADLIFT} and not item.get('planned_weights') and barbell_step_kg:
                        b=benchmarks.get(BENCHMARK_KEYS[sid]) or {}
                        initial=start_barbell_weight(b,barbell_step_kg,'volume' if item['reps'] in {'10-12','8-12'} else 'work',level_for(profile))
                        if initial is not None:
                            item['planned_weights']=[initial]*item['sets']
        repairs=repair_optional_duplicates(plan,ids)
        load_limitations=apply_reported_load(plan,athlete_load)
        report=audit_plan(plan,catalog,have=have,level=level_for(profile),minutes=minutes,count=count,
                          required_anchors=ids,benchmarks=benchmarks,capabilities=bodyweight_capacity(profile,benchmarks))
        if report["errors"]:
            raise IntentError("План не прошёл проверку: "+report["errors"][0]["message"])
        if priority=='none' and getattr(profile,'focus',None):
            from backend.core.training_quality import focus_dose_limits
            class NoFocusProfile:
                # No ORM state copying or mutation of the user's saved profile.
                focus=()
                def __getattr__(self,name):
                    return getattr(profile,name)
            base_profile=NoFocusProfile()
            try:
                baseline=build_preview(base_profile,exercises,goal=goal,priority=priority,equipment=equipment,
                    cycle_weeks=cycle_weeks,barbell_step_kg=barbell_step_kg,benchmarks=benchmarks,
                    session_count=session_count,session_minutes=session_minutes,machine_access=machine_access,
                    equipment_steps=equipment_steps,athlete_load=athlete_load)
            except IntentError:
                # An independently valid focus plan doesn't become invalid
                # just because its comparison template cannot be built.
                focus_limits=[{"code":"focus_limit","message":"Не удалось построить сопоставимый план без акцента в выбранных условиях; дополнительный объём не подтверждён."}]
            else:
                focus_limits=focus_dose_limits(plan,baseline,profile.focus)
            if focus_limits:
                report['limitations'].extend(focus_limits)
                report['status']='limited'
        if load_limitations:
            report["limitations"].extend(load_limitations)
            report["status"]="limited"
        annotate_calibration(plan,catalog)
        plan["quality"]={**{k:v for k,v in report.items() if k!="errors"},"repairs":repairs}
        # Shorter advanced calibration requires a validated starter for every
        # priority barbell exposure, not just self-reported experience.
        priority_items=[item for day in plan['days'] for item in day['exercises'] if item['source_id'] in ids]
        confirmed_baseline=(bool(ids) and set(ids)<={BENCH,SQUAT,DEADLIFT} and bool(priority_items)
                            and all(item.get('planned_weights') and len(item['planned_weights'])==item['sets']
                                    and all(isinstance(w,(int,float)) and 0<w<=500 for w in item['planned_weights']) for item in priority_items))
        plan["phase_plan"]=phase_plan(cycle_weeks,goal,level_for(profile),priority,confirmed_baseline=confirmed_baseline)
        return plan

    if priority == "powerlifting":
        return checked(_powerlifting_preview(profile, anchor_by_source, count, minutes, goal, label, reason,
                                    cycle_weeks, benchmarks, barbell_step_kg))

    anchors = [[] for _ in range(count)]
    if len(ids) == 1:
        anchors[0].append(ids[0])
        anchors[2 if count >= 3 else 1].append(ids[0])
    elif priority == "streetlifting":
        anchors[0].extend(ids)
        anchors[-1].extend(ids)
    week = {"days":basic_days(profile, goal, priority, count, anchor_by_source, anchors, session_minutes=minutes, benchmarks=benchmarks)}
    level = level_for(profile)
    exposures = {}
    all_anchor_ids = {anchor_by_source[sid].id for sid in ids}
    results = []
    reduced_dose=False
    for index, day in enumerate(week["days"]):
        items = []
        for sid in anchors[index]:
            e = anchor_by_source[sid]
            light = exposures.get(sid, 0) > 0
            exposures[sid] = exposures.get(sid, 0) + 1
            barbell = sid in {BENCH, SQUAT, DEADLIFT}
            if sid in {ASSISTED, INCLINE, WALL}:
                sets, reps = 2, "5-8"
            elif barbell:
                sets, reps = (2, "4-6" if sid==DEADLIFT else "6-8") if light else ((2 if level=="beginner" or minutes<=25 else 3), "4-6")
            else:
                sets, reps = (2, "5-8") if light else (3, "5-8")
            baseline = benchmarks.get("pushups" if sid in {INCLINE,WALL} and priority=="pushups" else BENCHMARK_KEYS.get(sid, "")) or {}
            recent_reps = baseline.get("reps")
            if recent_reps is None and sid==PULLUPS:
                recent_reps={"6_10":6,"gt10":10}.get(getattr(profile,"pullups",None))
            if recent_reps is None and sid==PUSHUPS:
                recent_reps={"10_20":10,"gt20":20}.get(getattr(profile,"pushups",None))
            recent_kg = baseline.get("weight_kg")
            if (sid==WALL and baseline.get("mode")=="wall" or sid==INCLINE and baseline.get("mode")=="incline") and recent_reps is not None:
                high=max(1,min(10,recent_reps-2))
                low=max(1,high-2)
                reps=f"{low}-{high}" if high!=low else str(high)
            planned_weights = None
            if barbell:
                start = start_barbell_weight(baseline, barbell_step_kg, ("light" if sid==DEADLIFT else "volume") if light else "work", level)
                if start is not None:
                    planned_weights = [start] * sets
            if sid in {PULLUPS, DIPS} and recent_reps and recent_kg and baseline.get("mode") == "weighted":
                # Reuse a reported available load, with fewer reps on a technique exposure.
                # No guessed plate increment or additional weight if no baseline exists.
                if recent_reps >= 7:
                    planned_weights = [recent_kg] * sets
                    reps = "3-5" if light else f"3-{min(recent_reps - 2, 8)}"
                elif recent_reps>=5:
                    planned_weights=[recent_kg]*sets
                    reps="2-3"
                else:
                    high=max(1,recent_reps-2)
                    low=max(1,high-1)
                    reps=f"{low}-{high}" if low!=high else str(high)  # bodyweight familiarization
            elif sid in {PUSHUPS, PULLUPS, DIPS} and recent_reps:
                high = max(1, min(15, recent_reps - 2))
                low = max(1, high - (2 if light else 1))
                reps = f"{low}-{high}" if low != high else str(high)
            emphasis=("light" if sid==DEADLIFT or not barbell else "volume") if light else "work"
            note = "Приоритетное движение: старт с 2–3 повторами в запасе; вес уточни по фактическому усилию."
            if barbell and light:
                note=("Технический день: более лёгкая становая, не наращивай вес ради выполнения плана. Оставляй 3–4 повтора в запасе."
                      if sid==DEADLIFT else "Объёмный день: меньше вес, больше повторов. Оставляй 3–4 повтора в запасе; не повторяй тяжёлый день.")
            if sid == ASSISTED:
                note = "Подбери резинку, с которой 5 чистых повторов оставляют 2–3 в запасе. Запиши резинку и опору; снижай помощь только после двух сопоставимых лёгких занятий."
            elif sid == WALL:
                note = "Старт от стены: подбери расстояние стоп, запиши его. Когда два раза легко при одинаковом расстоянии, проверь более трудный вариант."
                if priority in {"dips","streetlifting"}:
                    note = "Подготовка жимовых мышц, не замена брусьям. Если пол пока недоступен, начни от стены; затем нужен посильный вариант брусьев с помощью."
            elif sid == INCLINE:
                note = "Отжимания от устойчивой высокой опоры. Запиши высоту в см. После двух сопоставимых лёгких занятий проверь немного более низкую опору; пол — только после чистых повторов."
            elif planned_weights and sid in {PULLUPS,DIPS}:
                note = "Указан ранее выполненный дополнительный вес, если он доступен сейчас. Оставь 2–3 повтора в запасе; если тяжело, начни без него."
            items.append(dict(exercise_id=e.id, source_id=sid, name=e.name, sets=sets,
                              reps=reps, rest_seconds=120 if light else 180, priority=True,
                              emphasis=emphasis, notes=note,
                              load_step_kg=barbell_step_kg if barbell else None, planned_weights=planned_weights))
        for item in day["exercises"]:
            e = pool[item["exercise_id"]]
            if e.id in all_anchor_ids:
                continue
            items.append({**item, "source_id":e.source_id, "name":e.name, "priority":False})

        def estimate():
            return adaptive_minutes(items)
        # Conservative initial volume and time cap; do not scale volume just because
        # a long slot was selected. Preserve the priority movement and basic roles.
        limit=10 if level=="beginner" else 16
        while len(items) > max(2, len(anchors[index])) and (estimate() > minutes or sum(i["sets"] for i in items)>limit):
            items.pop()
        # A minimal, honest session beats refusing workable equipment/time.
        # Reduce the *optional* dose before blocking; never erase a target.
        while len(items)>=2 and estimate()>minutes:
            optional=next((i for i in reversed(items) if not i["priority"] and i["sets"]>1),None)
            if optional is None:break
            optional["sets"]-=1
            reduced_dose=True
        if len(items) < 2 or estimate() > minutes:
            raise IntentError("План не помещается в это время с выбранным приоритетом")
        results.append({"name": ("Силовая "+chr(65+index)) if priority in {"powerlifting","streetlifting"} else day["name"], "estimated_minutes":estimate(), "exercises":items})
    target = None
    target_sid = PULLUPS if priority=="first_pullup" else anchor_for_target
    if target_reps is not None or priority=="first_pullup":
        strict = next((e for e in exercises if getattr(e, "source_id", None)==target_sid and e.owner_user_id is None
                       and not (set(e.equipment or []) - have)), None)
        if strict is None:
            raise IntentError("Не найдена карточка целевого движения")
        target = dict(exercise_id=strict.id, reps=1 if priority=="first_pullup" else target_reps, weight_kg=target_weight_kg or 0)
    if reduced_dose or minutes<=30 and priority=="none":
        reason += " Короткий режим: стартовый объём ограничен временем, одна-две рабочие серии на дополнительные движения вместо спешки и сокращения отдыха."
    if priority=="none" and level in {"intermediate","advanced"}:
        reason += " Рабочие дни отличаются по диапазонам повторений и допустимым альтернативам; ключевые роли повторяются намеренно. При дефиците стартовый объём сдержан, при наборе — больше рабочих подходов, при поддержании — без обязательного повышения."
    if priority in {"bench","squat","deadlift"}:
        reason += " Отдельные силовой и объёмный/технический дни. Подсобка не заменяет целевой подъём; нагрузка других групп ограничена, чтобы сохранять восстановление."
    if not equipment & {"Турник","Брусья","Гантели","Гантель","Гиря","Гири","Штанга","Резина","Эспандер","Блок","Тренажёр"}:
        reason += " Без инвентаря возможности нагрузить спину ограничены: для полноценной тяги пригодится резинка или турник."
    if INCLINE in ids or WALL in ids or ASSISTED in ids:
        reason += " Начинаем с облегчённого варианта и фиксируем первый рабочий подход."
    return checked({"strength_target":target,"goal":goal, "goal_label":label, "priority":priority,
            "explanation":reason, "cycle_weeks": cycle_weeks, "days":results})


def _powerlifting_preview(profile, by_source, count, minutes, goal, label, reason, cycle_weeks, benchmarks, step):
    """Specificity-first microcycle. Each slot has an explicit movement role; no generic muscle-slot filler."""
    # 2/3/4 sessions are different schedules, not a random reordering of the bodybuilding split.
    # On four sessions, squat/bench/deadlift have separate work days; lower-fatigue practice repeats squat and bench.
    slot_map = {
        2: [("Присед + жим", [(SQUAT,"work"),(BENCH,"work")], [("Bent_Over_Barbell_Row","Верх спины: умеренно в день без становой"),("Plank","Корпус: устойчивость в приседе")]),
            ("Становая + жим объём", [(DEADLIFT,"work"),(BENCH,"light")], [("supported_row","Спина: тяга сидя или с опорой"),("Dead_Bug","Корпус: контроль положения таза")])],
        3: [("Присед + техника жима", [(SQUAT,"work"),(BENCH,"light")], [("Bent_Over_Barbell_Row","Верх спины: умеренно в день без становой"),("Plank","Корпус: устойчивость в приседе")]),
            ("Становая + жим", [(DEADLIFT,"work"),(BENCH,"work")], [("supported_row","Спина: тяга сидя или с опорой"),("Dead_Bug","Корпус: контроль положения таза")]),
            ("Присед техника + жим объём", [(SQUAT,"light"),(BENCH,"volume")], [("Lying_Leg_Curls","Задняя поверхность бедра"),("Dead_Bug","Устойчивость корпуса")])],
        4: [("Присед · силовой день", [(SQUAT,"work")], [("Lying_Leg_Curls","Задняя поверхность бедра"),("Stiff-Legged_Barbell_Deadlift","Задняя цепь, умеренно"),("Plank","Корпус: устойчивость в приседе")]),
            ("Жим · силовой день", [(BENCH,"work")], [("Bent_Over_Barbell_Row","Верх спины: стабильность на скамье"),("Close-Grip_Barbell_Bench_Press","Трицепс: вспомогательный жим")]),
            ("Становая + техника приседа", [(DEADLIFT,"work"),(SQUAT,"light")], [("Dead_Bug","Корпус: контроль положения таза")]),
            ("Жим · объём", [(BENCH,"volume")], [("Bent_Over_Barbell_Row","Верх спины: стабильность на скамье"),("Close-Grip_Barbell_Bench_Press","Трицепс: вспомогательный жим")])]
    }
    level = getattr(profile,"experience",None) or "beginner"
    def estimate(items):
        return adaptive_minutes(items)
    result=[]
    for name, main, extras in slot_map[count]:
        items=[]
        for sid, emphasis in main:
            e=by_source[sid]
            if emphasis=="work":
                sets,reps,role=(3 if level!="beginner" else 2),"4-6","Основное движение: устойчивые рабочие подходы"
            elif emphasis=="light":
                sets,reps,role=2,"5-6","Техника: легче рабочего дня, сохраняй запас"
            else:
                sets,reps,role=3 if level!="beginner" else 2,"6-8","Объём: больше повторов при меньшей нагрузке"
            b=benchmarks.get(BENCHMARK_KEYS[sid],{})
            start=start_barbell_weight(b,step,emphasis,level)
            weights=[start]*sets if start is not None else None
            role += ". Вес — стартовая оценка; держи 2–3 повтора в запасе, снизь при необходимости."
            items.append(dict(exercise_id=e.id,source_id=sid,name=e.name,sets=sets,reps=reps,rest_seconds=180,
                              priority=True,emphasis=emphasis,role=role,notes=role,
                              load_step_kg=step,planned_weights=weights))
        if estimate(items)>minutes:
            raise IntentError("На основные движения троеборья с полноценным отдыхом не хватает выбранной длительности")
        # Accessories are optional and role-bound; a short session always preserves the competition movements.
        for sid,role in extras:
            if sid=="supported_row":
                sid=next((x for x in SUPPORTED_ROWS if x in by_source),None)
            e=by_source.get(sid)
            if e is None or (level=="beginner" and e.difficulty not in ("beginner",)):
                continue
            if sid=="Stiff-Legged_Barbell_Deadlift" and any(i["source_id"]=="Lying_Leg_Curls" for i in items):
                continue
            accessory=dict(exercise_id=e.id,source_id=sid,name=e.name,sets=2,reps="8-12",
                           rest_seconds=90,priority=False,role=role,notes=role)
            if sid=="Plank": accessory.update(reps="20-30 сек",unit="seconds")
            if sid=="Dead_Bug": accessory["notes"] += ". На каждую сторону."
            if estimate(items+[accessory])<=minutes:
                items.append(accessory)
        result.append(dict(name=name,estimated_minutes=estimate(items),exercises=items))
    return dict(strength_target=None,goal=goal,goal_label=label,priority="powerlifting",cycle_weeks=cycle_weeks,
                explanation=reason+" Троеборье: соревновательные движения первыми; техника и объём отделены от силового дня. Подсобка выбрана по её роли и доступному времени, без обязательной работы до отказа.",days=result)
