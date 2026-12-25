"""Conservative program recommendations for healthy adults; no equipment guessing."""
import re
from datetime import date

# questionnaire equipment code -> equipment names used in content/exercises/exercises.json
EQUIPMENT = {
    "bodyweight": {"Собственный вес", "Коврик"},
    "dumbbells": {"Гантели", "Гантель"},
    "barbell": {"Штанга"},
    "bench": {"Скамья"},
    "pullup_bar": {"Турник"},
    "cable_machine": {"Блок"},
    "machine": {"Тренажёр"},
    "kettlebell": {"Гиря", "Гири"},
    "band": {"Резина"},
}
ALWAYS_AVAILABLE = {"Собственный вес", "Коврик"}
LEVELS = ["beginner", "intermediate", "advanced"]
# Old questionnaire cannot confirm equipment, weighted capacity or a muscle specialization.
# These remain visible in the stock library for an explicit, informed manual choice.
MANUAL_SPECIALTIES = {
    "Стритлифтинг · силовой блок", "Спина · продвинутый акцент",
    "Плечи · продвинутый акцент", "Ягодицы · продвинутый акцент",
    "Троеборье · продвинутый силовой блок",
}


def compatible_ability(program, profile) -> bool:
    for day in program.days:
        for item in day.items:
            sid = getattr(item.exercise, "source_id", None)
            if sid in {"Parallel_Bar_Dip", "Weighted_Pull_Ups"}:
                return False  # legacy profile cannot confirm dips or added-load capability
            if sid == "Pullups":
                capacity = {"1_5": 1, "6_10": 6, "gt10": 11}.get(getattr(profile, "pullups", None), 0)
                upper = max(map(int, re.findall(r"\d+", str(item.reps))), default=500)
                if upper + 2 > capacity or (getattr(item, "notes", None) or "").startswith("Дополнительный вес:"):
                    return False
    return True


def score_program(program, experience: str | None, equipment: list[str] | None, sessions: int | None, goal: str | None = None, minutes: int | None = None) -> tuple[float, list[str]]:
    """0..100 and human-readable reasons. `program` has .level, .days_per_week, .days[].items[].exercise.equipment."""
    reasons = []
    have = set(ALWAYS_AVAILABLE).union(*(EQUIPMENT.get(e, set()) for e in equipment or []))
    exercises = [i.exercise for d in program.days for i in d.items]
    usable = [e for e in exercises if required_equipment(e) <= have]
    coverage = len(usable) / len(exercises) if exercises else 0
    score = 40 * coverage
    if coverage == 1:
        reasons.append("всё оборудование у тебя есть")
    elif coverage >= 0.5:
        reasons.append(f"подходит {round(coverage * 100)}% упражнений по оборудованию")

    if experience in LEVELS and program.level in LEVELS:
        gap = abs(LEVELS.index(experience) - LEVELS.index(program.level))
        score += 20 * {0: 1, 1: 0.4}.get(gap, 0)
        if gap == 0:
            reasons.append("по твоему уровню подготовки")

    if sessions:
        diff = abs(program.days_per_week - sessions)
        score += 20 * max(0.0, 1 - diff / 3)
        if diff == 0:
            reasons.append(f"{sessions} тренировки в неделю, как ты хочешь")
        else:
            reasons.append(f"план рассчитан на {program.days_per_week} дня в неделю, выбрано {sessions}")
    if goal:
        muscle_goal = goal in ("muscle_gain", "mass_gain")
        compatible = ("мыш" in program.goal.lower() or "масс" in program.goal.lower()) if muscle_goal else any(x in program.goal.lower() for x in ("офп", "здоров", "жир", "поддерж"))
        if compatible:
            score += 10
            reasons.append("цель программы соответствует твоей цели")
    if minutes:
        estimate = max((estimate_day_minutes(d) for d in program.days), default=0)
        score += 10 * min(1, minutes / max(1, estimate))
        reasons.append(f"около {estimate} мин на занятие" if estimate <= minutes else f"потребуется около {estimate} мин, больше выбранных {minutes}")
    return round(score, 1), reasons


def estimate_day_minutes(day) -> int:
    seconds = 300  # general warm-up, an estimate rather than a promise
    for item in day.items:
        numbers = re.findall(r"\d+", str(item.reps))
        upper = max(map(int, numbers), default=10)
        work = upper if getattr(item, "unit", "reps") == "seconds" or "сек" in str(item.reps) else upper * 3
        sides = 2 if re.search(r"на каждую (?:сторону|руку|ногу)|в каждую сторону",getattr(item,"notes",None) or "",re.I) else 1
        seconds += item.sets * work * sides + max(0, item.sets - 1) * item.rest_seconds + 60
        if (getattr(item, "notes", None) or "").startswith("Дополнительный вес:"):
            seconds += 240  # progressive warmup / loading setup for each added-load movement
    return round(seconds / 60)


def compatible_program(program, equipment) -> bool:
    have = set(ALWAYS_AVAILABLE).union(*(EQUIPMENT.get(e, set()) for e in equipment or []))
    return bool(program.days) and all(required_equipment(i.exercise) <= have for d in program.days for i in d.items)


def required_equipment(exercise) -> set[str]:
    cable = re.search("блок|кроссовер", getattr(exercise, "name", ""), re.IGNORECASE)
    required = {"Блок" if item == "Тренажёр" and cable else item for item in exercise.equipment or []}
    if getattr(exercise, "source_id", None) in {"Barbell_Bench_Press_-_Medium_Grip", "Barbell_Squat"}:
        required.add("Стойки")
    return required



# questionnaire self-test -> points: 0 weak, 1 fair, 2 strong ("не знаю" doesn't count)
TEST_POINTS = {
    "squats": {"lt15": 0, "15_30": 1, "gt30": 2},
    "pushups": {"lt10": 0, "10_20": 1, "gt20": 2},
    "pullups": {"none": 0, "1_5": 1, "6_10": 2, "gt10": 2},
}


def tested_level(profile) -> str | None:
    """Level by what the body can do now (squats, push-ups, pull-ups); None when nothing was answered."""
    points = [TEST_POINTS[k].get(getattr(profile, k, None)) for k in TEST_POINTS]
    known = [p for p in points if p is not None]
    if not known:
        return None
    avg = sum(known) / len(known)
    return "beginner" if avg < 0.75 else "intermediate" if avg < 1.6 else "advanced"


def training_level(profile) -> tuple[str | None, bool]:
    """The stated experience, but not above what the self-test shows (years off training count less than today's form).
    Second value: the test lowered it."""
    stated, tested = profile.experience, tested_level(profile)
    if stated in LEVELS and tested in LEVELS and LEVELS.index(tested) < LEVELS.index(stated):
        return tested, True
    return stated or tested, False


def recommend(programs, profile) -> dict | None:
    if profile is None or not programs:
        return None
    if getattr(profile, 'injury', None) not in (None, '', 'none') or (getattr(profile, 'birth_year', None) is not None and date.today().year-profile.birth_year <= 18):
        return None
    level, by_test = training_level(profile)
    # An accessory module cannot replace a balanced weekly program.
    level_limit = LEVELS.index(level) if level in LEVELS else 0
    eligible = [p for p in programs if not p.name.startswith("Модуль ·") and p.name not in {"Гиря · хват и кисти", "Гиря · динамика и техника", "Турник · первые подтягивания"} and p.days_per_week >= 2
                and p.name not in MANUAL_SPECIALTIES and p.level in LEVELS and LEVELS.index(p.level) <= level_limit
                and compatible_program(p, profile.equipment) and compatible_ability(p, profile)]
    if not eligible:
        return None
    # A stock template cannot silently change the requested weekly schedule or time.
    if profile.sessions_per_week:
        eligible = [p for p in eligible if p.days_per_week == profile.sessions_per_week]
    if getattr(profile, "session_minutes", None):
        eligible = [p for p in eligible if max((estimate_day_minutes(d) for d in p.days),default=0) <= profile.session_minutes]
    if not eligible:
        return None
    scored = [(score_program(p, level, profile.equipment, profile.sessions_per_week, getattr(profile, "goal", None), getattr(profile, "session_minutes", None)), p) for p in eligible]
    (score, reasons), best = max(scored, key=lambda x: x[0][0])
    if by_test and "по твоему уровню подготовки" in reasons:
        reasons = [("по твоей форме сейчас (приседания, отжимания)" if r == "по твоему уровню подготовки" else r) for r in reasons]
    return {"program_id": best.id, "score": score, "reasons": reasons}
