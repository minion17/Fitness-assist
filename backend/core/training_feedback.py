"""Derive next-session targets from comparable completed sessions without changing the journal."""
import re
from datetime import timedelta

ADAPTIVE_PROGRAM = "nextly_adaptive_v1"
ADVICE = {
    "phase_hold":"Сейчас облегчённая или калибровочная фаза. Не повышаем вес и повторы по журналу; сохрани запас.",
    "weekly_recovery_hold":"За последние 7 дней есть два тяжёлых занятия с этим движением. Без прибавки; проверь, не стоит ли временно уменьшить объём.",
    "recent_hard_hold":"За последние 48 часов это движение уже было тяжёлым в другой тренировке. Сегодня без автоматической прибавки; уточни усилие.",
    "sleep_hold":"В утренней записи указано меньше 6 часов сна. Сегодня не прибавляем по журналу; ориентируйся на фактическое усилие и технику.",
    "initial_confirmed":"Стартовый вес уже задан в программе. Проверь его по фактическому усилию; сохраняй технику и запас повторов.",
    "maintain":"Цель — поддерживать форму. Если нагрузка посильная, сохраняй её; обязательная прибавка не нужна.",
    "baseline": "Сопоставимых записей пока нет. Подбери посильный стартовый вариант, запиши повторы, вес и ощущения.",
    "return": "Этот день программы давно не повторялся. Начни с посильного варианта, не прибавляй по старой записи.",
    "insufficient": "Не все подходы записаны однозначно. Не повышай нагрузку по этой записи.",
    "hard": "Последний раз было тяжело. Не прибавляй; если не держишь технику, выбери более лёгкий вариант.",
    "below_range": "Не добрал нижнюю границу повторений. Не повышай нагрузку; проверь паузу и выбери посильный вариант.",
    "more_reps": "Ты в диапазоне повторений. В следующий раз можно добрать повтор с тем же весом, если есть запас.",
    "hold": "Верхняя граница достигнута. Повтори нагрузку: пока нет двух сопоставимых лёгких занятий.",
    "bodyweight": "Дважды выполнил все повторы с запасом. Можно обсудить более сложный вариант, не добавляя вес автоматически.",
    "calibration": "Рабочий вес ещё не подтверждён: запиши фактически выполненные повторы, вес и усилие. Не считай пустой вес нулевой нагрузкой.",
    "recovery": "Два сопоставимых тяжёлых занятия подряд. Не повышай нагрузку; снизь её или число подходов и оцени восстановление.",
    "review_stall": "Три сопоставимых занятия без роста повторов при том же весе. Если цель — прогресс, проверь отдых, технику и объём; для поддержания это нормально.",
    "ready": "Дважды выполнил все повторы с запасом. Если есть небольшой шаг веса, можешь рассмотреть прибавку. Вес не меняли.",
}


def comparison_gap(schedule):
    """Exclusive maximum gap for comparable sessions of this repeating day.
    Weekly/flexible days normally recur after seven days; A/B 2/2 after eight;
    on 7/7 the same slot can recur after fourteen days. Buffers are policy, not physiology.
    """
    return {"2_2":11,"7_7":18}.get((schedule or {}).get("kind"),10)


def recent_workload(exercise_id, now, rows):
    """Only logged repetition sets; separate rolling 7-day windows.

    This is journal coverage, not a measurement of effective muscle stimulus.
    Duplicate set identities are counted once. Unlogged activity is unknown.
    """
    sets=[set(),set()]
    sessions=[set(),set()]
    for row in rows:
        age=now-row['at']
        if row['exercise_id']!=exercise_id or not timedelta(0)<=age<timedelta(days=14):
            continue
        window=int(age>=timedelta(days=7))
        sets[window].add((row['log_id'],row.get('planned_item_id'),row['number']))
        sessions[window].add(row['log_id'])
    return dict(recent_sets=len(sets[0]),previous_sets=len(sets[1]),
                recent_sessions=len(sessions[0]),previous_sessions=len(sessions[1]))


def progression_hold(exercise_id, now, recent, phase=None):
    # Conservative no-increase guard, not a universal recovery rule.
    hard=[e for e in recent if e['exercise_id']==exercise_id and e['effort']=='hard'
          and timedelta(0)<=now-e['at']<timedelta(days=7)]
    if len({e['at'].astimezone(now.tzinfo).date() for e in hard})>=2:
        return 'weekly_recovery_hold'
    if any(now-e['at']<=timedelta(hours=48) for e in hard):
        return 'recent_hard_hold'
    if phase and phase.get('kind') in {'calibrate','review'}:
        return 'phase_hold'
    return None


def decide(reps, count, history, now, *, load_step_kg=None, bodyweight_progression=False, band_assisted=False,
           requires_external_load=False,max_gap_days=7,skill_stage=None,allow_increase=True,confirmed_starter=False,suppress_increase=False,hold_reason=None):
    target = re.fullmatch(r"\s*(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?\s*", reps)
    if not target or not 1 <= count <= 50:
        return None
    low = int(target[1])
    high = int(target[2] or target[1])
    if not 1 <= low <= high:
        return None

    def valid(event):
        sets = event["sets"]
        return (len(sets) == count and sorted(s["number"] for s in sets) == list(range(1, count + 1))
                and all(s["duration"] is None and s["reps"] and s["reps"] > 0 for s in sets))

    def ready(event):
        # A rating on the final working set is an explicit, low-friction
        # observation. Earlier unrated sets remain unknown (never copied).
        # All prescribed reps must be complete; any known non-easy set vetoes an increase.
        if not valid(event):
            return False
        ordered = sorted(event["sets"], key=lambda s: s["number"])
        return (ordered[-1].get("effort") == "easy"
                and all(s["reps"] >= high and s.get("effort") in (None, "easy") for s in ordered))

    setup_required=band_assisted or skill_stage in {"wall","incline"}
    def result(code):
        # Explicit same-day check-in is a conservative product guard, not a medical estimate.
        if code in {"ready","more_reps","bodyweight","less_assistance","skill_progression"}:
            if suppress_increase:
                code="sleep_hold"
            elif hold_reason in {"phase_hold","recent_hard_hold","weekly_recovery_hold"}:
                code=hold_reason
        if skill_stage in {"wall","incline"}:
            geometry="расстояние стоп от стены" if skill_stage=="wall" else "высоту опоры"
            skill_messages={
                "support_unknown":f"Запиши {geometry} в сантиметрах: без этого сложность не сравнивается.",
                "skill_progression":("Два сопоставимых занятия с запасом. Попробуй более сложное положение или устойчивую высокую опору; зафиксируй новый вариант и рабочие повторы." if skill_stage=="wall" else
                    "Два сопоставимых занятия с запасом. Попробуй устойчивую опору немного ниже; верни прежнюю высоту, если чистые повторы не получаются."),
                "hold":f"Сохраняй ту же геометрию: запиши {geometry}. Пока нет двух лёгких занятий при одинаковых условиях.",
                "hard":"Упрости положение и оставь больше повторов в запасе.",
                "below_range":"Не добрал повторы. Выбери более лёгкое положение и зафиксируй его.",
                "recovery":"Два тяжёлых занятия в одинаковой позиции. Упрости вариант или уменьши число подходов.",
                "review_stall":"Проверь отдых и технику; сравнивай повторы при той же геометрии.",
                "more_reps":"Постепенно добирай повторы при той же геометрии, сохраняя запас.",
            }
            return {"code":code,"message":skill_messages.get(code) or ADVICE[code],"next_target":None}
        if band_assisted:
            band_messages = {
                "assistance_unknown": "Запиши конкретную резинку и положение опоры (стопа или колено). Без этого нагрузки несопоставимы.",
                "less_assistance": "Два сопоставимых занятия с запасом. Попробуй небольшое снижение помощи с резинкой меньшей поддержки, если техника сохраняется; иначе верни прежнюю.",
                "hold": "Оставь ту же резинку и положение опоры, пока нет двух сопоставимых лёгких занятий.",
                "hard": "Не уменьшай помощь. Если тяжело выполнять чистые повторы, возьми резинку с большей поддержкой.",
                "below_range": "Не добрал повторы. Выбери больше помощи или посильное число повторов.",
                "recovery": "Два тяжёлых занятия подряд. Не уменьшай помощь: попробуй больше поддержки или меньше подходов, проверь восстановление.",
                "review_stall": "Несколько сопоставимых занятий без прогресса. Проверь технику и восстановление, пока сохрани помощь.",
                "more_reps": "С той же резинкой и опорой постепенно добирай повторы, сохраняя технику и запас.",
            }
            return {"code": code, "message": band_messages.get(code) or ADVICE[code], "next_target": None}
        message = ADVICE[code]
        next_target = None
        if code not in ("baseline", "initial_confirmed", "return", "insufficient", "calibration"):
            ordered = sorted(history[0]["sets"], key=lambda s: s["number"])
            kg_set = {s["weight"] for s in ordered}
            kg = next(iter(kg_set)) if len(kg_set) == 1 else None
            reliable = kg is not None and 0 <= kg <= 500
            step = load_step_kg
            small = reliable and step is not None and 0.5 <= step <= min(5, kg * 0.1)
            if reliable:
                reps = [min(high, max(low, s["reps"])) for s in ordered]
                if code == "bodyweight" and bodyweight_progression:
                    stable = min(s["reps"] for e in history[:2] for s in e["sets"])
                    ceiling = max(high, 15)
                    if stable < ceiling:
                        reps = [stable + 1] * count
                        message = f"Две тренировки с запасом. Предлагаем {stable + 1} повторов без дополнительного веса."
                    else:
                        reps = [min(ceiling, s["reps"]) for s in ordered]
                elif code in ("hard", "below_range", "recovery"):
                    if small and kg > step:
                        kg = round(kg - step, 3)
                        reps = [low] * count
                        message = (ADVICE["recovery"]+" " if code=="recovery" else "")+f"Следующая тренировка легче: {kg:g} кг и {low} повторов. Если техника не держится, остановись и подбери посильный вариант."
                    elif code == "hard" and min(reps) > low:
                        reps = [max(low, n - 1) for n in reps]
                    else:
                        kg = None
                elif code == "ready" and small and kg + step <= 500:
                    kg = round(kg + step, 3)
                    reps = [low] * count
                    message = f"Два сопоставимых занятия с запасом. Следующая цель: {kg:g} кг и {low} повторов."
                elif code == "more_reps":
                    reps = [min(high, n + (s["effort"] == "easy")) for n, s in zip(reps, ordered)]
                if kg is not None:
                    next_target = {"weight_kg": kg, "reps": reps}
        return {"code": code, "message": message, "next_target": next_target}

    history = sorted((e for e in history if e["at"] <= now), key=lambda e: e["at"], reverse=True)
    if not history:
        return result("initial_confirmed" if confirmed_starter and requires_external_load else "calibration" if requires_external_load else "baseline")
    local_date = lambda event: event["at"].astimezone(now.tzinfo).date()
    # Multiple logs on the same day aren't multiple comparable exposures.
    history = list({local_date(e):e for e in reversed(history)}.values())[::-1]
    last = history[0]
    if (now.date() - local_date(last)).days >= max_gap_days:
        return result("return")
    if not valid(last):
        return result("insufficient")
    sets = last["sets"]
    if requires_external_load and any(not isinstance(s.get("weight"),(int,float)) or s["weight"]<=0 for s in sets):
        return result("calibration")
    def setup(event):
        if not valid(event) or any(s.get("weight") != 0 or not (s.get("assistance") or "").strip() for s in event["sets"]):
            return None
        labels = {" ".join(s["assistance"].casefold().split()) for s in event["sets"]}
        return next(iter(labels)) if len(labels) == 1 else None
    if setup_required and setup(last) is None:
        return result("assistance_unknown" if band_assisted else "support_unknown")
    def close(a,b):
        return 0 < (local_date(a)-local_date(b)).days < max_gap_days
    def hard(event):
        return any(s.get("effort")=="hard" for s in event["sets"])
    prev=history[1] if len(history)>1 and close(last,history[1]) and valid(history[1]) else None
    if prev and hard(last) and hard(prev) and (not setup_required or setup(last)==setup(prev)):
        return result("recovery")
    if hard(last):
        return result("hard")
    if not allow_increase and all(x["reps"]>=low for x in sets):
        return result("maintain")
    if allow_increase and len(history)>=3 and prev and valid(history[2]) and close(prev,history[2]):
        recent=history[:3]
        efforts=[s.get("effort") for e in recent for s in e["sets"]]
        weights={s.get("weight") for e in recent for s in e["sets"]}
        totals=[sum(s["reps"] for s in e["sets"]) for e in recent]
        if (len(weights)==1 and (not setup_required or setup(last)==setup(prev)==setup(history[2])) and
                all(x=="ok" for x in efforts) and totals[0]<=totals[1]<=totals[2]):
            return result("review_stall")
    if any(s["reps"] < low for s in sets):
        return result("below_range")
    if any(s["reps"] < high for s in sets):
        return result("more_reps")
    if ready(last) and prev and ready(prev):
        if setup_required:
            return result(("less_assistance" if band_assisted else "skill_progression") if setup(last)==setup(prev) else "hold")
        weights={s["weight"] for e in [last,prev] for s in e["sets"]}
        if len(weights)==1:
            kg=next(iter(weights))
            if kg==0:
                return result("bodyweight")
            if kg>0:
                return result("ready")
    return result("hold")


def progression_allowed(program):
    """Maintaining body/form is distinct from an explicit strength goal."""
    request=(getattr(program,"training_context",None) or {}).get("request") or {}
    return not (request.get("goal")=="maintain" and request.get("priority")=="none")
