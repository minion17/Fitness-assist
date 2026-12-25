from datetime import datetime, timedelta, timezone

from backend.core.training_feedback import decide
from backend.core.training_intent import build_preview
from test_training_intent import profile, catalog


NOW = datetime(2026, 12, 21, tzinfo=timezone.utc)


def session(days, reps, kg, effort="easy"):
    return {"at": NOW-timedelta(days=days), "sets": [
        {"number": i, "reps": n, "weight": kg, "effort": effort, "duration": None}
        for i, n in enumerate(reps, 1)
    ]}


def test_two_same_effort_and_weight_prescribe_confirmed_step_and_reset_reps():
    logs = [session(2, (10, 10), 50), session(4, (10, 10), 50)]
    assert decide("8-10", 2, logs, NOW, load_step_kg=2.5)["next_target"] == {"weight_kg": 52.5, "reps": [8, 8]}
    assert decide("8-10", 2, logs, NOW)["next_target"] == {"weight_kg": 50, "reps": [10, 10]}
    assert decide("8-10", 2, logs, NOW, load_step_kg=6)["next_target"]["weight_kg"] == 50


def test_hard_and_undershot_use_smaller_step_but_incomplete_and_stale_do_not_autofill():
    logs = [session(2, (7, 7), 50, "hard")]
    assert decide("8-10", 2, logs, NOW, load_step_kg=2.5)["next_target"] == {"weight_kg": 47.5, "reps": [8, 8]}
    assert decide("8-10", 2, logs, NOW)["next_target"] is None
    assert decide("8-10", 2, [session(2, (10,), 50)], NOW)["next_target"] is None
    assert decide("8-10", 2, [session(7, (10, 10), 50)], NOW)["next_target"] is None


def test_rep_progression_stays_within_range_and_never_adds_extra_weight_to_bodyweight():
    logs = [session(2, (8, 9), 0)]
    assert decide("8-10", 2, logs, NOW, load_step_kg=2.5)["next_target"] == {"weight_kg": 0, "reps": [9, 10]}


def test_streetlifting_has_independent_anchors_and_a_light_exposure():
    plan = build_preview(profile(days=3), catalog(), goal="maintain", priority="streetlifting",
                         equipment={"Турник", "Брусья"}, cycle_weeks=8,benchmarks={"pullups":{"reps":8},"dips":{"reps":10}})
    assert plan["cycle_weeks"] == 8
    for sid in ("Pullups", "Parallel_Bar_Dip"):
        items = [i for d in plan["days"] for i in d["exercises"] if i["source_id"] == sid]
        assert {i["emphasis"] for i in items} == {"work", "light"}
        assert next(i["sets"] for i in items if i["emphasis"]=="light") < next(i["sets"] for i in items if i["emphasis"]=="work")


def test_barbell_step_and_lighter_dose_only_where_relevant():
    plan = build_preview(profile(level="intermediate",days=2), catalog(), goal="gain_muscle", priority="bench",
                         equipment={"Штанга", "Скамья", "Стойки"}, barbell_step_kg=2.5)
    first, second = [next(x for x in d["exercises"] if x["priority"]) for d in plan["days"]]
    assert first["load_step_kg"] == second["load_step_kg"] == 2.5
    assert (first["sets"], second["sets"]) == (3, 2)
    gear={getattr(e,'source_id',None):set(e.equipment or []) for e in catalog()}
    # The confirmed barbell increment is also useful for barbell accessories;
    # no other resistance gets an invented step.
    assert all(i.get('load_step_kg')==2.5 if 'Штанга' in gear[i['source_id']] else not i.get('load_step_kg')
               for d in plan['days'] for i in d['exercises'] if not i['priority'])


def test_gym_bench_keeps_foundations_instead_of_obscure_or_redundant_accessories():
    plan = build_preview(profile(level="intermediate", days=2), catalog(),
                         goal="gain_muscle", priority="bench",
                         equipment={"Штанга", "Стойки", "Скамья"})
    for day in plan["days"]:
        assert sum("жим штанги лежа" in e["name"].lower().replace("ё", "е") for e in day["exercises"]) == 1
    ids = {i["source_id"] for d in plan["days"] for i in d["exercises"]}
    assert "Jefferson_Squats" not in ids
    assert {"Barbell_Squat", "Bent_Over_Barbell_Row"} <= ids


def test_squat_and_deadlift_have_independent_priority_modes():
    for priority, equip, sid in [
        ("squat", {"Штанга", "Стойки"}, "Barbell_Squat"),
        ("deadlift", {"Штанга"}, "Barbell_Deadlift"),
    ]:
        plan = build_preview(profile(days=2), catalog(), goal="maintain", priority=priority, equipment=equip)
        assert [i["source_id"] for d in plan["days"] for i in d["exercises"] if i["priority"]] == [sid, sid]
