"""A training plan made for one person: from the exercise library, by the questionnaire (goal, level, days, minutes,
gear, injury, focus). Pure functions over exercise rows, so the choices are testable without a database."""
import re

from backend.core.programs import ALWAYS_AVAILABLE, EQUIPMENT, training_level

MARK = "Подобрана под тебя"  # Program.goal of a generated program: one per user, rebuilt in place

# slot -> the library's main-muscle keys that fill it
SLOT = {
    "chest": {"chest"}, "back": {"lats", "middle back"}, "shoulders": {"shoulders"}, "biceps": {"biceps"}, "triceps": {"triceps"},
    "quads": {"quadriceps"}, "hams": {"hamstrings"}, "glutes": {"glutes"}, "calves": {"calves"}, "abs": {"abdominals"},
}
FULL = ["quads", "chest", "back", "hams", "shoulders", "abs", "biceps", "triceps", "glutes", "calves"]
UPPER = ["chest", "back", "shoulders", "back", "chest", "biceps", "triceps", "abs", "shoulders", "back"]
LOWER = ["quads", "hams", "glutes", "quads", "hams", "calves", "abs", "glutes", "quads", "calves"]
PUSH = ["chest", "shoulders", "chest", "triceps", "shoulders", "triceps", "abs", "chest", "triceps", "shoulders"]
PULL = ["back", "back", "biceps", "back", "biceps", "abs", "back", "biceps", "back", "abs"]
# questionnaire focus -> slots it adds to the days that train that area
FOCUS = {"arms": ["biceps", "triceps"], "chest": ["chest"], "belly": ["abs"], "glutes": ["glutes"], "legs": ["quads", "hams"], "back": ["back"]}
LABEL = {"full": "Всё тело", "upper": "Верх тела", "lower": "Низ тела", "push": "Жимы", "pull": "Тяги", "legs": "Ноги"}
TEMPLATE = {"full": FULL, "upper": UPPER, "lower": LOWER, "push": PUSH, "pull": PULL, "legs": LOWER}

# what each injury rules out: names (and the lower back's muscle) the exercise would load
AVOID = {
    "knees": re.compile(r"присед|выпад|прыж|болгар|пистолет|бёрпи|берпи|запрыг", re.I),
    "back": re.compile(r"становая|наклон|доброе утро|гудмор|гиперэкстенз|рывок|толчок", re.I),
    "shoulders": re.compile(r"жим стоя|армейск|из-за головы|подбородк|на брусьях|швунг|рывок|толчок", re.I),
}
ALLOWED_LEVEL = {"beginner": {"beginner"}, "intermediate": {"beginner", "intermediate"}, "advanced": {"beginner", "intermediate", "advanced", "expert"}}


def split(sessions: int, level: str) -> list[str]:
    """Which kind of day each weekly session is."""
    if sessions <= 3:
        return ["push", "pull", "legs"][:sessions] if sessions == 3 and level == "advanced" else ["full"] * sessions
    return {4: ["upper", "lower"] * 2, 5: ["push", "pull", "legs", "upper", "lower"]}.get(sessions, ["push", "pull", "legs"] * 2)


def usable(e, have: set[str], level: str, injury: str | None) -> bool:
    if e.owner_user_id is not None or e.category != "strength" or not e.primary_muscles:
        return False
    if e.difficulty not in ALLOWED_LEVEL[level] or not set(e.equipment or []) <= have:
        return False
    if injury in AVOID and (AVOID[injury].search(e.name) or injury == "back" and "lower back" in e.primary_muscles):
        return False
    return not (injury == "shoulders" and e.mechanic == "compound" and "shoulders" in e.primary_muscles)


def prescription(goal: str, level: str, compound: bool) -> tuple[int, str, int]:
    """sets, reps, rest in seconds"""
    if goal in ("weight_loss", "fat_loss"):
        return 3, "12-15", 45
    if goal == "maintenance":
        return 3, "8-12", 60
    sets = 4 if compound and level != "beginner" else 3
    return (sets, "6-10", 120) if compound and level != "beginner" else (sets, "10-12" if level == "beginner" else "10-15", 90 if level == "beginner" else 75)


def build(profile, exercises, *, exact_equipment: set[str] | None = None, foundation_ids: set[str] | None = None) -> dict:
    """{'name', 'days': [{'name', 'exercises': [{exercise_id, sets, reps, rest_seconds}]}]}; no days when nothing fits the gear."""
    level = training_level(profile)[0] or "beginner"
    level = level if level in ALLOWED_LEVEL else "beginner"
    if exact_equipment is None:
        have = set(ALWAYS_AVAILABLE).union(*(EQUIPMENT.get(c, set()) for c in profile.equipment or []))
        have |= {"Скамья"} if "Штанга" in have else set()  # legacy questionnaire presumption
    else:
        have = set(ALWAYS_AVAILABLE) | exact_equipment
    pool = [e for e in exercises if usable(e, have, level, profile.injury)]
    sessions = len(profile.training_days or []) or profile.sessions_per_week or 3
    count = max(3, min(10, (profile.session_minutes or 45) // 8))  # ~8 min per exercise with warm-up sets and rest
    used: dict[int, int] = {}
    days = []
    kinds = split(min(sessions, 7), level)
    seen: dict[str, int] = {}
    for n, kind in enumerate(kinds):
        occ = seen[kind] = seen.get(kind, -1) + 1  # which of the week's days of this kind
        shift = occ % 2 * 2 if kind == "full" and foundation_ids is None else 0  # full-body days start from different muscles
        template = TEMPLATE[kind][shift:] + TEMPLATE[kind][:shift]
        extras = [s for f in (profile.focus or [])[:2] for s in FOCUS.get(f, []) if s in template][:2]
        slots = template[: count - len(extras)] + extras + template[count - len(extras):]  # the rest only fills what the gear couldn't
        today: list = []
        for i, slot in enumerate(slots):
            if len(today) == count:
                break
            options = [e for e in pool if SLOT[slot] & set(e.primary_muscles) and e not in today]
            if not options:
                continue
            options.sort(key=lambda e: (bool(foundation_ids and getattr(e, 'source_id', None) not in foundation_ids), used.get(e.id, 0), (e.mechanic != "compound") == (i < 3), "Другое оборудование" in (e.equipment or []),
                                        not e.images, (e.id + n * 7) % 11))
            today.append(options[0])
            used[options[0].id] = used.get(options[0].id, 0) + 1
        if len(today) >= 3:
            title = f"{LABEL[kind]} {'ABC'[occ]}" if kinds.count(kind) > 1 else LABEL[kind]
            items = []
            for e in today:
                sets, reps, rest = prescription(profile.goal, level, e.mechanic == "compound")
                items.append({"exercise_id": e.id, "sets": sets, "reps": reps, "rest_seconds": rest})
            days.append({"name": title, "exercises": items})
    return {"name": "Моя программа под тебя", "days": days}
