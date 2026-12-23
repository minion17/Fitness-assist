"""Program rules independent of the database; catalog resolution uses the existing seed contract."""
import json
from pathlib import Path
from types import SimpleNamespace as NS

from backend.core.programs import compatible_program, recommend, score_program


def program(pid=1, gear=None, days=2, goal="ОФП", name="Все тело", reps="8-12", rest=90):
    item = NS(exercise=NS(equipment=gear or [], is_bodyweight=not gear), sets=3, reps=reps, rest_seconds=rest, unit="reps")
    return NS(id=pid, name=name, goal=goal, level="beginner", days_per_week=days, days=[NS(items=[item])] * days)


def profile(**changes):
    return NS(**(dict(experience="beginner", equipment=["bodyweight"], sessions_per_week=2, goal="maintenance", session_minutes=30, squats=None, pushups=None, pullups=None) | changes))


def test_missing_equipment_is_not_recommended_even_when_schedule_matches():
    unavailable = program(1, ["Штанга", "Скамья"])
    available = program(2)
    assert not compatible_program(unavailable, ["barbell"])
    assert recommend([unavailable, available], profile(equipment=["barbell"]))["program_id"] == 2
    assert recommend([unavailable], profile()) is None
    assert compatible_program(program(gear=["Гиря"]), ["kettlebell"])
    assert not compatible_program(program(gear=["Скакалка"]), ["bodyweight"])


def test_goal_time_and_days_change_ranking_without_sex_stereotypes():
    short = program(1, goal="Набор мышц", rest=60)
    long = program(2, goal="Набор мышц", reps="30", rest=900)
    assert recommend([long, short], profile(goal="muscle_gain"))["program_id"] == 1
    assert score_program(short, "beginner", [], 2, "muscle_gain", 30)[0] > score_program(short, "beginner", [], 2, "maintenance", 30)[0]
    assert recommend([short, program(3, days=4)], profile(sessions_per_week=4))["program_id"] == 3
    assert recommend([program(name="Модуль · Бицепс")], profile()) is None
    assert recommend([program(1, days=3), program(2, days=4, goal="Набор мышц")], profile(sessions_per_week=3, goal="muscle_gain"))["program_id"] == 1
    harder = program(3, days=4)
    harder.level = "intermediate"
    assert recommend([harder], profile(sessions_per_week=4)) is None


def test_home_migration_only_matches_the_untouched_original():
    from backend.seed.program_updates import LEGACY_HOME, is_original_home
    for name, days in LEGACY_HOME.items():
        ids = {e["name"]: i for i, e in enumerate(e for d in days for e in d["exercises"])}
        actual = NS(name=name, days=[NS(day_name=d["day_name"], items=[NS(exercise_id=ids[e["name"]], sets=e["sets"], reps=str(e["reps"]), rest_seconds=e["rest_seconds"], notes=e.get("notes"), unit=e.get("unit", "reps"), superset=e.get("superset")) for e in d["exercises"]]) for d in days])
        assert is_original_home(actual, ids)
        actual.days[0].items[0].sets += 1
        assert not is_original_home(actual, ids)


def test_program_catalog_resolves_every_reference_and_preserves_equipment_boundaries():
    root = Path(__file__).resolve().parents[1] / "content"
    exercises = {e["name"]: e for filename in ("exercises.json", "translated_exercises.json") for e in json.loads((root / "exercises" / filename).read_text())}
    programs = json.loads((root / "programs/programs.json").read_text())
    assert len({p["name"] for p in programs}) == len(programs)
    assert any(p["days_per_week"] == 4 and len(p["days"]) == 4 for p in programs)
    assert any(p["days_per_week"] == 2 and "всё тело" in p["name"].lower() for p in programs)
    for p in programs:
        for day in p["days"]:
            for item in day["exercises"]:
                assert item["name"] in exercises, (p["name"], item["name"])
                assert item["sets"] > 0 and item["rest_seconds"] >= 0
                if p["name"].startswith("Гиря ·"):
                    assert set(exercises[item["name"]]["equipment"]) <= {"Гиря", "Гири", "Коврик", "Собственный вес"}

def test_general_recommendation_excludes_specialist_skill_modules_and_injury():
    skill=program(name="Гиря · динамика и техника")
    pullup=program(name="Турник · первые подтягивания")
    assert recommend([skill,pullup],profile()) is None
    assert recommend([program()],profile(injury="knees")) is None
    assert recommend([program()],profile(birth_year=2014)) is None

def test_questionnaire_does_not_invent_gear():
    assert not compatible_program(program(gear=["Штанга","Стойки"]), ["barbell"])
    assert not compatible_program(program(gear=["Брусья"]), ["pullup_bar"])
    assert not compatible_program(program(gear=["Эспандер"]), ["band"])

def test_missing_exact_schedule_or_time_does_not_offer_wrong_stock_template():
    assert recommend([program(days=2)],profile(sessions_per_week=3)) is None
    assert recommend([program(rest=1800)],profile(session_minutes=20)) is None
