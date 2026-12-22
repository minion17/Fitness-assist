"""Derive next-session targets from comparable completed sessions without changing the journal."""
import re

ADAPTIVE_PROGRAM = "nextly_adaptive_v1"
ADVICE = {
    "baseline": "Сопоставимых записей пока нет. Подбери посильный стартовый вариант, запиши повторы, вес и ощущения.",
    "return": "Этот день программы давно не повторялся. Начни с посильного варианта, не прибавляй по старой записи.",
    "insufficient": "Не все подходы записаны однозначно. Не повышай нагрузку по этой записи.",
    "hard": "Последний раз было тяжело. Не прибавляй; если не держишь технику, выбери более лёгкий вариант.",
    "below_range": "Не добрал нижнюю границу повторений. Не повышай нагрузку; проверь паузу и выбери посильный вариант.",
    "more_reps": "Ты в диапазоне повторений. В следующий раз можно добрать повтор с тем же весом, если есть запас.",
    "hold": "Верхняя граница достигнута. Повтори нагрузку: пока нет двух сопоставимых лёгких занятий.",
    "bodyweight": "Дважды выполнил все повторы с запасом. Можно обсудить более сложный вариант, не добавляя вес автоматически.",
    "ready": "Дважды выполнил все повторы с запасом. Если есть небольшой шаг веса, можешь рассмотреть прибавку. Вес не меняли.",
}


def decide(reps, count, history, now, *, load_step_kg=None, bodyweight_progression=False, band_assisted=False):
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
        return valid(event) and all(s["reps"] >= high and s["effort"] == "easy" for s in event["sets"])

    def result(code):
        if band_assisted:
            band_messages = {
                "assistance_unknown": "Запиши конкретную резинку и положение опоры (стопа или колено). Без этого нагрузки несопоставимы.",
                "less_assistance": "Два сопоставимых занятия с запасом. Попробуй небольшое снижение помощи с резинкой меньшей поддержки, если техника сохраняется; иначе верни прежнюю.",
                "hold": "Оставь ту же резинку и положение опоры, пока нет двух сопоставимых лёгких занятий.",
                "hard": "Не уменьшай помощь. Если тяжело выполнять чистые повторы, возьми резинку с большей поддержкой.",
                "below_range": "Не добрал повторы. Выбери больше помощи или посильное число повторов.",
                "more_reps": "С той же резинкой и опорой постепенно добирай повторы, сохраняя технику и запас.",
            }
            return {"code": code, "message": band_messages.get(code) or ADVICE[code], "next_target": None}
        message = ADVICE[code]
        next_target = None
        if code not in ("baseline", "return", "insufficient"):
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
                elif code in ("hard", "below_range"):
                    if small and kg > step:
                        kg = round(kg - step, 3)
                        reps = [low] * count
                        message = f"Следующая тренировка легче: {kg:g} кг и {low} повторов. Если техника не держится, остановись и подбери посильный вариант."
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
        return result("baseline")
    last = history[0]
    local_date = lambda event: event["at"].astimezone(now.tzinfo).date()
    if (now.date() - local_date(last)).days >= 7:
        return result("return")
    if not valid(last):
        return result("insufficient")
    sets = last["sets"]
    def setup(event):
        if not valid(event) or any(s.get("weight") != 0 or not (s.get("assistance") or "").strip() for s in event["sets"]):
            return None
        labels = {" ".join(s["assistance"].casefold().split()) for s in event["sets"]}
        return next(iter(labels)) if len(labels) == 1 else None
    if band_assisted and setup(last) is None:
        return result("assistance_unknown")
    if any(s["effort"] == "hard" for s in sets):
        return result("hard")
    if any(s["reps"] < low for s in sets):
        return result("below_range")
    if any(s["reps"] < high for s in sets):
        return result("more_reps")
    if ready(last) and len(history) > 1:
        prev = history[1]
        if 0 < (now.date() - local_date(prev)).days < 7 or (now.date() == local_date(prev)):
            if local_date(prev) != local_date(last) and ready(prev):
                if band_assisted:
                    return result("less_assistance" if setup(last) == setup(prev) else "hold")
                weights = {s["weight"] for e in [last, prev] for s in e["sets"]}
                if len(weights) == 1:
                    kg = next(iter(weights))
                    if kg == 0:
                        return result("bodyweight")
                    if kg > 0:
                        return result("ready")
    return result("hold")
