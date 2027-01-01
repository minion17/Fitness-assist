"""Derive next-session targets from comparable completed sessions without changing the journal."""
import re
from math import isfinite
from datetime import timedelta

ADAPTIVE_PROGRAM = "nextly_adaptive_v1"
ADVICE = {
    "bodyweight_unknown":"Дополнительный вес записан, но масса тела на момент тренировок неизвестна. Не повышаем нагрузку автоматически; уточни условия и рабочие повторы.",
    "cardio_hold":"За последние 24 часа записано интенсивное кардио с нагрузкой на ноги (от 10 минут, усилие от 7/10). Сегодня без автоматической прибавки в этом движении. Если ноги ещё утомлены, выбери посильный более лёгкий вариант; это не измерение восстановления.",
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


def valid_working_weight(value, *, external=False):
    return (isinstance(value,(int,float)) and not isinstance(value,bool) and isfinite(value)
            and 0<=value<=500 and (value>0 or not external))


def valid_bodyweight(value):
    return isinstance(value,(int,float)) and not isinstance(value,bool) and isfinite(value) and 20<=value<=350


def decide(reps, count, history, now, *, load_step_kg=None, bodyweight_progression=False, weighted_bodyweight_comparable=False, band_assisted=False,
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
                and all(s["duration"] is None and isinstance(s["reps"],int) and not isinstance(s["reps"],bool) and 0<s["reps"]<=500 for s in sets))

    def ready(event):
        # A rating on the final working set is an explicit, low-friction
        # observation. Earlier unrated sets remain unknown (never copied).
        # All prescribed reps must be complete; any known non-easy set vetoes an increase.
        if not valid(event) or not all(valid_working_weight(s.get("weight"),external=requires_external_load) for s in event["sets"]):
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
            elif hold_reason in {"phase_hold","recent_hard_hold","weekly_recovery_hold","cardio_hold"}:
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
        if code not in ("baseline", "initial_confirmed", "return", "insufficient", "calibration", "bodyweight_unknown"):
            ordered = sorted(history[0]["sets"], key=lambda s: s["number"])
            kg_set = {s["weight"] for s in ordered}
            kg = next(iter(kg_set)) if len(kg_set) == 1 else None
            reliable = kg is not None and 0 <= kg <= 500
            step = load_step_kg
            if len(kg_set) > 1 and code in ("hard", "below_range", "recovery"):
                # Mixed working weights are separate observations. Do not lose
                # the actionable regression just because there is no mean weight.
                # A twice-hard exercise gets a reduction in every working slot;
                # a single hard/missed slot must not raise any other slot.
                weights = [s["weight"] for s in ordered]
                affected = [code == "recovery" or s.get("effort") == "hard" or s["reps"] < low for s in ordered]
                known = all(isinstance(w, (int, float)) and isfinite(w) and 0 < w <= 500 for w in weights)
                if known and step is not None and any(affected) and all(
                        not reduce or (w > step and 0.5 <= step <= min(5, w * 0.1))
                        for w, reduce in zip(weights, affected)):
                    next_target = {
                        "weights_kg": [round(w - step, 3) if reduce else w for w, reduce in zip(weights, affected)],
                        "reps": [low if reduce else min(high, s["reps"]) for s, reduce in zip(ordered, affected)],
                    }
                    message += " Предлагаем снизить вес только в отмеченных тяжёлых или недобранных подходах; при повторной тяжёлой нагрузке — во всех. Остальные не повышаем."
                return {"code": code, "message": message, "next_target": next_target}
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
    if any(not valid_working_weight(s.get("weight"),external=requires_external_load) for s in sets):
        return result("calibration")
    # Journal weight for weighted bodyweight movements is external load only.
    # Current profile weight cannot reconstruct session-time body mass; a change
    # in external load alone is not evidence of the same total loading.
    weighted_bodyweight=bodyweight_progression and any(isinstance(s.get("weight"),(int,float)) and s["weight"]>0 for s in sets)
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
    prev=history[1] if len(history)>1 and close(last,history[1]) and valid(history[1]) and all(valid_working_weight(s.get("weight"),external=requires_external_load) for s in history[1]["sets"]) else None
    if weighted_bodyweight and (not weighted_bodyweight_comparable or not valid_bodyweight(last.get("bodyweight_kg")) or not prev or
            not valid_bodyweight(prev.get("bodyweight_kg")) or last["bodyweight_kg"]!=prev["bodyweight_kg"]):
        # Never infer session mass from the live profile. Even an equal system
        # load with different body mass is not sufficient for prescribing more
        # external weight. The record view can describe the observed system load.
        if hard(last):
            code="recovery" if prev and hard(prev) else "hard"
            return {"code":code,"message":ADVICE[code],"next_target":None}
        return result("bodyweight_unknown")
    if prev and hard(last) and hard(prev) and (not setup_required or setup(last)==setup(prev)):
        return result("recovery")
    if hard(last):
        return result("hard")
    def ordered_weights(event):
        return [s.get("weight") for s in sorted(event["sets"],key=lambda s:s["number"])]
    weights=ordered_weights(last)
    prev_weights=ordered_weights(prev) if prev else []
    mixed=not setup_required and (len(set(weights))>1 or len(set(prev_weights))>1)
    if mixed:
        # A different weight in each working slot is a valid observation, not
        # a session-average load. Require explicit effort on each changed slot;
        # the final-set-only shortcut is reserved for uniform loading.
        if not all(isinstance(w,(int,float)) and isfinite(w) and 0<w<=500 for w in weights):
            return result("calibration" if requires_external_load else "insufficient")
        latest=sorted(sets,key=lambda s:s["number"])
        if any(s["reps"]<low for s in latest):
            return result("below_range")
        reps=[min(high,s["reps"]) for s in latest]
        next_weights=list(weights)
        code="hold" if allow_increase else "maintain"
        prior=sorted(prev["sets"],key=lambda s:s["number"]) if prev else []
        if allow_increase and not suppress_increase and hold_reason not in {"phase_hold","recent_hard_hold","weekly_recovery_hold","cardio_hold"}:
            for i,s in enumerate(latest):
                if s.get("effort")!="easy":
                    continue
                if s["reps"]<high:
                    reps[i]+=1;code="more_reps" if code!="ready" else code
                elif (prior and not hard(prev) and prior[i]["reps"]>=high and prior[i].get("effort")=="easy" and
                      prev_weights[i]==weights[i] and load_step_kg is not None and
                      0.5<=load_step_kg<=min(5,weights[i]*0.1) and weights[i]+load_step_kg<=500):
                    next_weights[i]=round(weights[i]+load_step_kg,3);reps[i]=low;code="ready"
        elif allow_increase:
            code="sleep_hold" if suppress_increase else hold_reason
        message=ADVICE[code] if code!="ready" else "Прибавляем только в подходах, где дважды записаны одинаковый вес, верхняя граница повторов и лёгкое усилие. Остальные веса сохраняем."
        return {"code":code,"message":message,"next_target":{"weights_kg":next_weights,"reps":reps}}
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
