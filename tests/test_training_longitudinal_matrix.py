"""Conservative policy invariants across cycle lengths and rotating schedules.
Synthetic policy checks, not clinical or performance-outcome validation.
"""
from datetime import datetime, timedelta, timezone
from itertools import product

import pytest

from backend.core.training_feedback import comparison_gap, decide
from backend.core.training_phases import apply_phase, phase_for, phase_plan, phase_starter_weights

NOW = datetime(2026, 12, 21, 12, tzinfo=timezone.utc)
BENCH = 'Barbell_Bench_Press_-_Medium_Grip'


@pytest.mark.parametrize('rounds,level,kind', product([4,8,12], ['beginner','intermediate','advanced'], ['weekly','2_2','7_7']))
def test_longitudinal_schedule_and_phase_guards(rounds, level, kind):
    interval = {'weekly':7,'2_2':8,'7_7':14}[kind]
    gap = comparison_gap({'kind':kind})
    base = [{'source_id':BENCH,'sets':4,'reps':'4-6','unit':'reps','planned_weights':[80]*4}]
    phases = phase_plan(rounds, 'gain_muscle', level, 'bench', confirmed_baseline=True)
    previous = None
    for r in range(1, rounds+1):
        phase = phase_for(phases, r)
        item = apply_phase(base, phase)[0]
        count = item['sets']
        lo, hi = map(int, item['reps'].split('-'))
        at = NOW + timedelta(days=r*interval)
        assert count == (3 if phase['kind'] in {'calibrate','review'} else 4)
        assert item['planned_weights'] == [80]*count  # no calendar-only weight ramp
        def event(age, effort='easy', reps=hi, weight=80, incomplete=False):
            return {'at':at-timedelta(days=age), 'prescribed_count':count,'prescribed_reps':item['reps'],
                    'sets':[dict(number=i+1,reps=reps,weight=weight,effort=effort,duration=None)
                            for i in range(count-int(incomplete))]}
        def feedback(*events, **kw):
            return decide(item['reps'],count,list(events),at,max_gap_days=gap,
                          load_step_kg=2.5,requires_external_load=True,**kw)
        fresh, older = event(1), event(interval+1)
        assert feedback(fresh, older)['next_target']['weight_kg'] == 82.5
        assert feedback(fresh, fresh)['code'] == 'hold'  # same calendar date isn't another exposure
        assert feedback(fresh, older, suppress_increase=True)['next_target']['weight_kg'] == 80
        assert feedback(fresh, older, hold_reason='phase_hold')['next_target']['weight_kg'] == 80
        hard = event(1,'hard')
        assert feedback(hard, older)['next_target']['weight_kg'] == 77.5
        assert feedback(hard,event(interval+1,'hard'))['code'] == 'recovery'
        assert feedback(event(1,'ok',lo-1),older)['code'] == 'below_range'
        assert feedback(event(1,incomplete=True),older)['code'] == 'insufficient'
        assert feedback(event(gap),older if interval+1>=gap else event(gap+interval))['code'] == 'return'
        assert feedback(event(-1))['code'] == 'calibration'
        if previous:
            prior_count, prior_reps, record = previous
            if (prior_count,prior_reps)!=(count,item['reps']):
                transferred=phase_starter_weights(record,count,item['reps'],at,gap,False)
                assert transferred == [80]*count
        previous = (count,item['reps'],event(0))
    assert phases[-1]['kind']=='review'
    assert base[0]['planned_weights']==[80]*4


def test_short_calibration_requires_experience_and_confirmed_baseline():
    for level in ('beginner','intermediate','advanced'):
        for confirmed in (False,True):
            phases=phase_plan(8,'gain_muscle',level,'bench',confirmed_baseline=confirmed)
            assert phases[0]['to_round']==(1 if confirmed and level=='advanced' else 2)
    phases=phase_plan(8,'maintain','advanced','none',confirmed_baseline=True)
    assert phases[0]['to_round']==2
