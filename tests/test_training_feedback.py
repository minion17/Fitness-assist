from datetime import datetime, timedelta, timezone

import pytest

from backend.core.training_feedback import decide

NOW = datetime(2026, 12, 21, tzinfo=timezone.utc)

def log(days, reps=(10, 10), effort="easy", weight=20, numbers=(1, 2)):
    return dict(at=NOW-timedelta(days=days), sets=[
        dict(number=n, reps=r, effort=effort, weight=weight, duration=None)
        for n, r in zip(numbers, reps)
    ])

@pytest.mark.parametrize(("history", "code"), [
    ([], "baseline"),
    ([log(2, reps=(8, 6))], "below_range"),
    ([log(2, reps=(8, 8), effort="hard")], "hard"),
    ([log(7)], "return"),
    ([log(2), log(4)], "ready"),
    ([log(2), log(2)], "hold"),
    ([log(2), log(4, effort=None)], "hold"),
    ([log(2), log(4, weight=18)], "hold"),
    ([log(2), log(4, weight=0)], "hold"),
    ([log(2, weight=0), log(4, weight=0)], "bodyweight"),
    ([log(2, numbers=(1, 1)), log(4)], "insufficient"),
    ([log(2, reps=(10,), numbers=(1,)), log(4)], "insufficient"),
    ([log(2, reps=(9, 8))], "more_reps"),
])
def test_feedback(history, code):
    assert decide("8–10", 2, history, NOW)["code"] == code

def test_stale_second_result_does_not_count():
    assert decide("8-10", 2, [log(2), log(12)], NOW)["code"] == "hold"

def test_timed_exercise_is_not_adapted():
    assert decide("45 сек", 2, [log(2)], NOW) is None


def test_bodyweight_can_add_one_rep_without_adding_weight():
    rows = [log(2, reps=(10,10), weight=0), log(4, reps=(10,10), weight=0)]
    assert decide("8-10", 2, rows, NOW, bodyweight_progression=True)["next_target"] == {
        "reps":[11,11],"weight_kg":0,
    }
    assert decide("8-10", 2, rows, NOW + timedelta(days=7), bodyweight_progression=True)["next_target"] is None
