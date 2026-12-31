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


@pytest.mark.parametrize("previous,current,effort,age,expected", [
    ("зелёная, стопа", "зелёная, стопа", "easy", 2, "less_assistance"),
    ("зелёная, колено", "зелёная, стопа", "easy", 2, "hold"),
    (None, None, "easy", 2, "assistance_unknown"),
    ("зелёная, стопа", "зелёная, стопа", "hard", 2, "hard"),
    ("зелёная, стопа", "зелёная, стопа", "easy", 7, "return"),
])
def test_band_uses_matching_setup_not_weight(previous, current, effort, age, expected):
    first = log(age+2, weight=0)
    last = log(age, weight=0, effort=effort)
    for event, band in ((first, previous), (last, current)):
        for s in event["sets"]:
            s["assistance"] = band
    result = decide("8-10", 2, [last, first], NOW, band_assisted=True)
    assert result["code"] == expected
    if expected == "less_assistance":
        assert result["next_target"] is None
        assert "меньшей" in result["message"]


def test_maintenance_does_not_automatically_chase_more_reps_or_weight():
    rows=[log(2,weight=50),log(4,weight=50)]
    result=decide("8-10",2,rows,NOW,load_step_kg=2.5,allow_increase=False)
    assert result["code"]=="maintain" and result["next_target"]["weight_kg"]==50
    body=decide("8-10",2,[log(2,weight=0),log(4,weight=0)],NOW,bodyweight_progression=True,allow_increase=False)
    assert body["code"]=="maintain" and max(body["next_target"]["reps"])<=10


def test_first_session_keeps_calculated_starter_but_not_stale_or_false_zero():
    initial=decide("4-6",3,[],NOW,requires_external_load=True,confirmed_starter=True)
    assert initial["code"]=="initial_confirmed" and initial["next_target"] is None
    assert decide("4-6",3,[],NOW,requires_external_load=True)["code"]=="calibration"
    wrong=log(1,reps=(6,6,6),numbers=(1,2,3),weight=0)
    assert decide("4-6",3,[wrong],NOW,requires_external_load=True,confirmed_starter=True)["code"]=="calibration"

def test_today_short_sleep_suppresses_only_progression_not_recovery():
    rows=[log(1,weight=50),log(4,weight=50)]
    normal=decide("8-10",2,rows,NOW,load_step_kg=2.5)
    assert normal["code"]=="ready" and normal["next_target"]["weight_kg"]==52.5
    today=decide("8-10",2,rows,NOW,load_step_kg=2.5,suppress_increase=True)
    assert today["code"]=="sleep_hold" and today["next_target"]=={"weight_kg":50,"reps":[10,10]}
    body=decide("8-10",2,[log(1,weight=0),log(4,weight=0)],NOW,bodyweight_progression=True,suppress_increase=True)
    assert body["code"]=="sleep_hold" and body["next_target"]["reps"]==[10,10]
    hard=[log(1,weight=50,effort="hard"),log(4,weight=50,effort="hard")]
    assert decide("8-10",2,hard,NOW,load_step_kg=2.5,suppress_increase=True)["code"]=="recovery"
    assert decide("8-10",2,[],NOW,requires_external_load=True,confirmed_starter=True,suppress_increase=True)["code"]=="initial_confirmed"

def test_short_sleep_does_not_change_setup_or_fabricate_a_target():
    partial_progress=decide("8-10",2,[log(1,reps=(8,9),weight=50)],NOW,suppress_increase=True)
    assert partial_progress["code"]=="sleep_hold" and partial_progress["next_target"]=={"weight_kg":50,"reps":[8,9]}
    rows=[log(1,weight=0),log(4,weight=0)]
    for event in rows:
        for s in event["sets"]:
            s["assistance"]="60 см"
    for kw in (dict(skill_stage="wall"),dict(skill_stage="incline"),dict(band_assisted=True)):
        held=decide("8-10",2,rows,NOW,suppress_increase=True,**kw)
        assert held["code"]=="sleep_hold" and held["next_target"] is None
        assert decide("8-10",2,[log(1,weight=0)],NOW,suppress_increase=True,**kw)["code"] in {"support_unknown","assistance_unknown"}


def test_explicit_last_set_effort_enables_progression_without_faking_earlier_ratings():
    rows = [log(1, weight=80), log(4, weight=80)]
    for event in rows:
        event['sets'][0]['effort'] = None
    assert decide('8-10', 2, rows, NOW, load_step_kg=2.5)['next_target'] == {'weight_kg': 82.5, 'reps': [8, 8]}
    rows[0]['sets'][0]['effort'] = 'ok'
    assert decide('8-10', 2, rows, NOW, load_step_kg=2.5)['code'] == 'hold'
    rows[0]['sets'][0]['effort'] = 'hard'
    assert decide('8-10', 2, rows, NOW, load_step_kg=2.5)['code'] == 'hard'
    rows[0]['sets'][0]['effort'] = 'easy'
    rows[0]['sets'][1]['effort'] = None
    assert decide('8-10', 2, rows, NOW, load_step_kg=2.5)['code'] == 'hold'


def mixed(days, weights, reps=(10,10), efforts=("easy","easy")):
    event=log(days,reps=reps)
    for s,w,e in zip(event['sets'],weights,efforts):
        s['weight']=w;s['effort']=e
    return event


def test_mixed_load_slots_progress_only_matching_explicit_easy_slots():
    rows=[mixed(1,(80,70)),mixed(4,(80,65))]
    result=decide('8-10',2,rows,NOW,load_step_kg=2.5)
    assert result['code']=='ready'
    assert result['next_target']=={'weights_kg':[82.5,70], 'reps':[8,10]}


def test_mixed_load_final_rating_does_not_infer_first_slot_easy():
    rows=[mixed(1,(80,70),efforts=(None,'easy')),mixed(4,(80,70),efforts=(None,'easy'))]
    assert decide('8-10',2,rows,NOW,load_step_kg=2.5)['next_target']=={'weights_kg':[80,72.5], 'reps':[10,8]}


def test_mixed_load_cross_day_hold_and_hard_guard():
    rows=[mixed(1,(80,70)),mixed(4,(80,70))]
    for hold in ('phase_hold','recent_hard_hold','weekly_recovery_hold'):
        r=decide('8-10',2,rows,NOW,load_step_kg=2.5,hold_reason=hold)
        assert r['code']==hold and r['next_target']=={'weights_kg':[80,70], 'reps':[10,10]}
    rows[0]['sets'][0]['effort']='hard'
    r=decide('8-10',2,rows,NOW,load_step_kg=2.5)
    assert r['code']=='hard' and r['next_target']=={'weights_kg':[77.5,70], 'reps':[8,10]}


def test_mixed_load_regression_is_slot_specific_and_conservative():
    rows=[mixed(1,(80,70),reps=(7,10),efforts=('ok','easy')),mixed(4,(80,70))]
    r=decide('8-10',2,rows,NOW,load_step_kg=2.5)
    assert r['code']=='below_range' and r['next_target']=={'weights_kg':[77.5,70],'reps':[8,10]}
    assert decide('8-10',2,rows,NOW)['next_target'] is None
    rows=[mixed(1,(80,70),efforts=('hard','easy')),mixed(4,(80,70),efforts=('easy','hard'))]
    r=decide('8-10',2,rows,NOW,load_step_kg=2.5)
    assert r['code']=='recovery' and r['next_target']=={'weights_kg':[77.5,67.5],'reps':[8,8]}
    rows=[mixed(1,(15,70),efforts=('hard','easy'))]
    assert decide('8-10',2,rows,NOW,load_step_kg=2.5)['next_target'] is None


def test_weighted_bodyweight_unknown_load_does_not_increase():
    rows=[log(1,weight=20),log(4,weight=20)]
    r=decide('8-10',2,rows,NOW,load_step_kg=2.5,bodyweight_progression=True)
    assert r['code']=='bodyweight_unknown' and r['next_target'] is None


def test_weighted_bodyweight_requires_matching_session_mass_for_increase():
    rows=[dict(log(1,weight=20),bodyweight_kg=80),dict(log(4,weight=20),bodyweight_kg=80)]
    assert decide('8-10',2,rows,NOW,load_step_kg=2,bodyweight_progression=True,weighted_bodyweight_comparable=True)['next_target']=={'weight_kg':22,'reps':[8,8]}
    rows[0]['bodyweight_kg']=85
    result=decide('8-10',2,rows,NOW,load_step_kg=2,bodyweight_progression=True,weighted_bodyweight_comparable=True)
    assert result['code']=='bodyweight_unknown' and result['next_target'] is None


def test_weighted_pushups_with_body_mass_still_not_equivalent_to_total_load():
    rows=[dict(log(1,weight=20),bodyweight_kg=80),dict(log(4,weight=20),bodyweight_kg=80)]
    assert decide('8-10',2,rows,NOW,load_step_kg=2,bodyweight_progression=True)['code']=='bodyweight_unknown'
