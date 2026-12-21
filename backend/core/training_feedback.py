"""Conservative advice from comparable completed sessions. Never changes a log or prescribed load."""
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


def decide(reps, count, history, now):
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
        return {"code": code, "message": ADVICE[code]}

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
                weights = {s["weight"] for e in [last, prev] for s in e["sets"]}
                if len(weights) == 1:
                    kg = next(iter(weights))
                    if kg == 0:
                        return result("bodyweight")
                    if kg > 0:
                        return result("ready")
    return result("hold")
