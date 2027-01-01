"""Regression fixtures discovered in Dec31 adaptive-engine audit (synthetic)."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace as NS
from backend.core.training_feedback import decide
from backend.core.training_phases import phase_starter_weights
from backend.core.training_cross_history import comparable_cross_history
import pytest

NOW = datetime(2026, 12, 31, 12, tzinfo=timezone.utc)
def event(age, n=3, reps='6-8', effort='easy', kg=80):
    return dict(at=NOW-timedelta(days=age),prescribed_count=n,prescribed_reps=reps,
                sets=[dict(number=i,reps=int(reps.split('-')[-1]),duration=None,weight=kg,effort=effort)
                      for i in range(1,n+1)])

def test_no_resurrection_across_changed_dose():
    from backend.core.training_phases import contiguous_prescription_history
    events=[event(1),event(4,n=2,effort='hard'),event(7)]
    history=contiguous_prescription_history(events,3,'6-8')
    assert history==events[:1]
    assert decide('6-8',3,history,NOW,load_step_kg=2.5)['next_target']['weight_kg']==80

def test_no_false_progress_with_invalid_legacy_weight():
    for weight in (True,float('nan'),float('inf'),-2,501):
        e=event(1,kg=weight)
        result=decide('6-8',3,[e,event(3,kg=weight)],NOW,load_step_kg=2.5,requires_external_load=True)
        assert result['code']=='calibration' and result['next_target'] is None

def test_block_carry_never_overrides_lower_observed_phase():
    from backend.core.training_phases import constrain_phase_starter
    assert constrain_phase_starter([80,80,80],[65,65,65])==[65,65,65]
    assert constrain_phase_starter([65,65,65],[80,80,80])==[65,65,65]
    assert constrain_phase_starter([80,80,80],[65,70,None])==[65,70,None]
    assert constrain_phase_starter(None,[65,65,65])==[65,65,65]

def test_more_sets_need_effort_observation_before_old_weight_carry():
    assert phase_starter_weights(event(1,n=2,effort=None),3,'6-8',NOW,10,False) is None
    assert phase_starter_weights(event(1,n=2,effort='ok'),3,'6-8',NOW,10,False)==[80]*3
    assert phase_starter_weights(event(1,n=3,effort=None),2,'6-8',NOW,10,False)==[80]*2

def test_cross_history_does_not_skip_hard_exact_observation():
    p=dict(exercise_id=1,sets=3,reps='6-8',unit='reps',rest_seconds=150,superset=None,notes='same',planned_weights=[80]*3)
    def log(age,effort):
        return NS(completed_at=NOW-timedelta(days=age),plan_snapshot=[dict(p,planned_item_id=9)],effort=None,bodyweight_kg=None,
                  sets=[NS(exercise_id=1,planned_item_id=9,set_number=i,reps=8,duration_seconds=None,
                           weight_kg=80,assistance=None,effort=effort) for i in range(1,4)])
    assert comparable_cross_history(p,[log(6,'easy'),log(4,'hard')],NOW)==[]
