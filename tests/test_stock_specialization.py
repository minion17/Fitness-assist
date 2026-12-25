"""Ready specialist plans are explicit manual choices, never questionnaire guesses."""
import json
from pathlib import Path
from types import SimpleNamespace as NS

from backend.core.programs import compatible_program, estimate_day_minutes, recommend, required_equipment

ROOT = Path(__file__).resolve().parents[1] / "content"


def catalog():
    return {p["name"]: p for p in json.loads((ROOT / "programs/programs.json").read_text())}


def exercises():
    return {e["name"]: e for file in ("exercises.json", "translated_exercises.json")
            for e in json.loads((ROOT / "exercises" / file).read_text())}


def stock(name):
    p, es = catalog()[name], exercises()
    days = [NS(items=[NS(**item, exercise=NS(**es[item["name"]])) for item in day["exercises"]])
            for day in p["days"]]
    return NS(**(p | {"id": 42, "days": days}))


def profile():
    return NS(experience="advanced", equipment=["dumbbells", "pullup_bar", "bodyweight", "bench"],
              sessions_per_week=3, session_minutes=90, goal="muscle_gain", squats="gt30",
              pushups="gt20", pullups="gt10")


def test_streetlifting_has_actual_weighted_movements_rest_and_equipment():
    p = stock("Стритлифтинг · силовой блок")
    assert p.level == "advanced"
    weighted = {"Подтягивания прямым хватом", "Отжимания на брусьях"}
    for day in p.days:
        assert 30 <= estimate_day_minutes(day) <= 60
        for item in day.items:
            if item.name in weighted:
                assert 180 <= item.rest_seconds <= 240
                assert item.reps in ("3-5", "4-6", "6-8")
                assert not hasattr(item, "planned_weights")
                assert item.exercise.is_bodyweight
                assert item.notes.startswith("Дополнительный вес:")
                assert "пояс" in p.description
    assert all(sum(name in {i.name for i in d.items} for d in p.days) >= 2 for name in weighted)
    assert not compatible_program(p, profile().equipment)
    assert recommend([p], profile()) is None
    assert "не менее 10" in p.description
    assert "дополнительный вес" in p.description


def test_muscle_specialties_are_distinct_manual_choices_not_generic_recommendations():
    names = ("Спина · продвинутый акцент", "Плечи · продвинутый акцент", "Ягодицы · продвинутый акцент")
    for name in names:
        p = stock(name)
        assert p.level == "advanced" and p.days_per_week == 3
        assert len({tuple((i.name, i.sets, i.reps) for i in d.items) for d in p.days}) == 3
        assert all(estimate_day_minutes(d) <= 60 for d in p.days)
        assert compatible_program(p, profile().equipment)
        assert recommend([p], profile()) is None
    assert len({tuple(i.name for i in stock(n).days[0].items) for n in names}) == 3


def test_general_stock_does_not_infer_pullup_or_dip_ability():
    p = NS(id=1, name="ОФП", level="advanced", goal="ОФП", days_per_week=3,
           days=[NS(items=[NS(exercise=NS(name="Подтягивания прямым хватом", source_id="Pullups",
                                         equipment=["Турник"]), sets=2, reps="8-12",rest_seconds=90)])])
    user = profile()
    user.pullups = "unknown"
    assert recommend([p], user) is None
    user.pullups = "6_10"
    assert recommend([p], user) is None
    user.pullups = "gt10"
    assert recommend([p], user) is None  # cannot confirm 12 repetitions with reserve
    p.days[0].items[0].reps = "6-8"
    assert recommend([p], user)["program_id"] == 1


def test_specialist_templates_seed_to_api_with_canonical_movements_and_not_recommended(client, seeded):
    from conftest import new_user_headers
    header = new_user_headers()
    result = client.get("/api/programs", headers=header)
    assert result.status_code == 200, result.text
    by_name = {p["name"]: p for p in result.json()}
    expected = ("Стритлифтинг · силовой блок", "Спина · продвинутый акцент", "Плечи · продвинутый акцент", "Ягодицы · продвинутый акцент")
    assert set(expected) <= by_name.keys()
    for name in expected:
        assert all(25 <= d["estimated_minutes"] <= 60 for d in by_name[name]["days"])
    street = by_name[expected[0]]
    weighted = [i for d in street["days"] for i in d["exercises"] if (i["notes"] or "").startswith("Дополнительный вес:")]
    assert {i["source_id"] for i in weighted} == {"Pullups", "Parallel_Bar_Dip"}
    assert all(i["planned_weights"] is None and i["is_bodyweight"] for i in weighted)
    assert client.put("/api/profile",headers=header,json={
        "sex":"male","birth_year":1996,"height_cm":180,"weight_kg":85,"activity":"moderate",
        "goal":"muscle_gain","experience":"advanced","equipment":["dumbbells","pullup_bar","bodyweight","bench"],
        "sessions_per_week":3,"session_minutes":90,"pullups":"gt10","squats":"gt30","pushups":"gt20"
    }).status_code == 200
    auth = client.post("/api/auth",headers=header)
    assert auth.status_code == 200, auth.text
    recommendation = auth.json()["recommended_program"]
    assert recommendation is None or recommendation["program_id"] not in {by_name[n]["id"] for n in expected}
