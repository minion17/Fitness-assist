"""Accelerated longitudinal API contracts for synthetic users, not athlete outcomes.

Every planned workout and set is submitted through the signed API; phase snapshots,
feedback and effort are not mocked. Only clock.now is advanced to avoid waiting weeks.
"""
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
import re

import pytest
from conftest import grant_pro, new_user_headers
from backend.core.training_phases import phase_for
from test_personal_programs import _profile
from test_training_v3 import GEAR

BENCH = "Barbell_Bench_Press_-_Medium_Grip"
START = datetime(2026, 9, 7, 12, tzinfo=timezone.utc)


def bounds(value):
    n = [int(x) for x in re.findall(r'\d+', value)]
    return n[0], n[-1]


@pytest.mark.parametrize('rounds,final_missed,final_lower', [(4,False,False),(8,False,False),(12,False,False),(4,True,False),(4,False,True)])
def test_advanced_bench_actual_logged_rounds_and_block_handoff(client, seeded, rounds, final_missed, final_lower):
    owner, other = new_user_headers(), new_user_headers()
    grant_pro(client, owner)
    observed = {}
    def req(method, path, **kw):
        r = client.request(method, path, headers=owner, **kw)
        assert r.status_code == 200, (path, r.text)
        return r.json()

    with patch('backend.core.clock.now', return_value=START):
        req('PUT', '/api/profile', json=_profile(experience='advanced', sessions_per_week=2))
        p = req('POST','/api/programs/generate/preview',json={'goal':'gain_muscle','priority':'bench',
              'equipment':sorted(GEAR),'cycle_weeks':rounds,'session_minutes':60,'barbell_step_kg':2.5,
              'benchmarks':{'bench':{'weight_kg':90,'reps':6}}, 'schedule':{'kind':'weekly','weekdays':[0,3]}})
        saved = req('POST','/api/programs',json={'name':f'Longitudinal QA {rounds}','adaptive':True,
              'cycle_weeks':rounds,'schedule':p['schedule'],'training_request':p['training_request'],'days':p['days']})
    pid=saved['id']; ids=[d['id'] for d in saved['days']]
    bench_id=next(e['exercise_id'] for e in saved['days'][0]['exercises'] if e['source_id']==BENCH)
    hard_round = 2 if rounds==4 and not final_missed and not final_lower else None
    visited=[]; regressions=0; increases=0; logged_sets=0
    for number in range(1, rounds+1):
        for di, day_id in enumerate(ids):
            at=START+timedelta(days=(number-1)*7+di*3)
            with patch('backend.core.clock.now', return_value=at):
                current=next(x for x in req('GET','/api/programs') if x['id']==pid)
                day=next(d for d in current['days'] if d['id']==day_id)
                phase=phase_for(saved['phase_prescriptions'],number)
                assert day['planned_round']==number
                assert current['cycle']['next_day_id']==day_id
                assert day['phase_label']==phase['label']
                feedback_path=f'/api/programs/{pid}/days/{day_id}/feedback'
                advice={r['exercise_id']:r for r in req('GET',feedback_path)}
                if final_lower and di==0 and number==2:
                    # Actual endpoint: adding sets + explicitly short sleep must
                    # leave automatic weight blank, with a user-readable reason.
                    req('POST','/api/checkin',json={'sleep':1,'energy':2})
                    held={r['exercise_id']:r for r in req('GET',feedback_path)}[bench_id]
                    assert held['code']=='phase_transition' and held['next_target'] is None, held
                    assert 'Подходов стало больше' in held['message'] and 'короткий сон' in held['message'],held
                    req('POST','/api/checkin',json={'sleep':3,'energy':2})
                    advice={r['exercise_id']:r for r in req('GET',feedback_path)}
                lid=req('POST','/api/workout-logs',json={'program_day_id':day_id,'planned_round':number,
                    'started_at':(at-timedelta(minutes=40)).isoformat()})['id']
                for e in day['exercises']:
                    low,high=bounds(e['reps']); key=(day_id,e['exercise_id'])
                    row=advice.get(e['exercise_id'],{}); target=row.get('next_target')
                    old=observed.get(key)
                    weights=[]
                    for i in range(e['sets']):
                        starter=(e.get('planned_weights') or [None]*e['sets'])[i]
                        if target:
                            weight=target['weights_kg'][i] if 'weights_kg' in target else target['weight_kg']
                        elif old:
                            # This is simulated manual calibration when the engine declines a target,
                            # not a weight attributed to the engine.
                            weight=old[min(i,len(old)-1)]
                        else:
                            weight=starter if starter is not None else (0 if e.get('is_bodyweight') else 20)
                        weights.append(weight)
                    is_priority=(di==0 and e['exercise_id']==bench_id)
                    if is_priority and number==hard_round:
                        # One genuinely mixed working session, with the first slot marked hard.
                        weights=[80]+[70]*(e['sets']-1)
                    if is_priority and hard_round and number==hard_round+1:
                        assert row['code']=='hard'
                        assert target and weights==[77.5]+[70]*(e['sets']-1)
                        regressions+=1
                    if is_priority and old and target and row['code']=='ready':
                        assert any(w>old[min(i,len(old)-1)] for i,w in enumerate(weights)), (rounds,number,row,old)
                        increases+=1
                    if is_priority and old and target and row['code'] in ('phase_transition','phase_hold','hard','recovery','below_range'):
                        assert all(w<=old[min(i,len(old)-1)] for i,w in enumerate(weights)), (rounds,number,row,old)
                    if final_lower and number==rounds and e['unit']=='reps' and not e.get('is_bodyweight'):
                        weights=[max(2.5,w-10) for w in weights]
                    for i,w in enumerate(weights,1):
                        data={'planned_item_id':e['planned_item_id'],'exercise_id':e['exercise_id'],'set_number':i,'weight_kg':w}
                        if e['unit']=='seconds':
                            data['duration_seconds']=high
                        else:
                            data['reps']=max(1,low-1) if final_missed and is_priority and number==rounds and i==1 else high
                        st=req('POST',f'/api/workout-logs/{lid}/sets',json=data)
                        effort='hard' if is_priority and number==hard_round and i==1 else 'easy'
                        req('POST',f'/api/workout-logs/{lid}/sets/{st["id"]}/effort',json={'effort':effort})
                    observed[key]=weights
                completed=req('POST',f'/api/workout-logs/{lid}/complete')
                assert completed['plan_completion']['status']=='complete'
                stored=req('GET',f'/api/workout-logs/{lid}')
                assert len(stored['sets'])==sum(e['sets'] for e in day['exercises'])
                logged_sets+=len(stored['sets'])
                assert client.get(f'/api/workout-logs/{lid}',headers=other).status_code==404
                visited.append(number)
    assert len(visited)==rounds*2
    assert regressions==(1 if hard_round else 0)
    if rounds>=8:
        assert increases>0
    print(f"rounds={rounds} final_missed={final_missed} workouts={len(visited)} sets={logged_sets} increases={increases} mixed_regressions={regressions}")
    final_at=START+timedelta(days=(rounds-1)*7+3,hours=1)
    with patch('backend.core.clock.now',return_value=final_at):
        current=next(x for x in req('GET','/api/programs') if x['id']==pid)
        assert current['cycle']['completed_rounds']==rounds and current['cycle']['next_day_id'] is None
        review=req('GET',f'/api/programs/{pid}/block-review')
        assert review['completed'] and review['draft']
        draft=next(e for e in review['draft']['days'][0]['exercises'] if e['exercise_id']==bench_id)
        # A long advanced block has different-rep strength practice, then a lighter final phase.
        # Do not discard recent valid observed work when only the earlier base phase is stale.
        summary=next(e for e in review['days'][0]['exercises'] if e['exercise_id']==bench_id)
        if final_missed:
            assert summary['code']=='below_range', summary
            assert not draft.get('planned_weights'), draft
        else:
            assert draft.get('planned_weights'), (rounds,summary['code'],summary['message'],summary['first'],summary['last'])
            if rounds>=8:
                assert all(w<=observed[(ids[0],bench_id)][0] for w in draft['planned_weights']), (rounds,draft)
        if final_lower:
            for day_id,review_day in zip(ids,review['draft']['days']):
                for e in review_day['exercises']:
                    measured=observed[(day_id,e['exercise_id'])]
                    proposed=e.get('planned_weights') or []
                    assert all(w is None or w<=measured[min(i,len(measured)-1)] for i,w in enumerate(proposed)), (e,measured)
        nxt=req('POST','/api/programs',json=review['draft'])
        assert nxt['cycle']['completed_rounds']==0
        assert nxt['training_context']['source_program_id']==pid
        assert all(d['estimated_minutes']<=60 for d in nxt['days'])
