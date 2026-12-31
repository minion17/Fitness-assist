from backend.core.training_phases import phase_plan, apply_phase, phase_for
from backend.core.training_completion import plan_completion
from types import SimpleNamespace as O


def test_round_phases_are_ordered_and_real_prescriptions_change():
    base=[{'planned_item_id':1,'exercise_id':10,'sets':3,'reps':'6-8','unit':'reps','planned_weights':[80,80,80],'rest_seconds':180}]
    for length in (4,8,12):
        phases=phase_plan(length,'gain_muscle','advanced','bench')
        assert [phase_for(phases,n)['kind'] for n in range(1,length+1)][-1]=='review'
        assert [n for p in phases for n in range(p['from_round'],p['to_round']+1)]==list(range(1,length+1))
        phase_counts=[apply_phase(base,phase_for(phases,n))[0]['sets'] for n in range(1,length+1)]
        assert min(phase_counts)<max(phase_counts)==3
        assert apply_phase(base,phase_for(phases,length))[0]['planned_weights']==[80,80]
        assert base[0]['sets']==3 # generation never mutates template/history
    assert len(phase_plan(12,'gain_muscle','advanced','bench'))>len(phase_plan(4,'gain_muscle','advanced','bench'))


def test_reduced_prescription_counts_its_own_planned_slots():
    base=[{'planned_item_id':1,'exercise_id':10,'sets':3,'reps':'6-8','unit':'reps','planned_weights':[80,80,80],'rest_seconds':180}]
    phase=phase_for(phase_plan(4,'gain_muscle','advanced','bench'),4)
    items=[O(id=i['planned_item_id'],**{k:v for k,v in i.items() if k!='planned_item_id'}) for i in apply_phase(base,phase)]
    logs=[O(planned_item_id=1,exercise_id=10,set_number=n,reps=7,duration_seconds=None) for n in (1,2)]
    assert plan_completion(items,logs)['status']=='complete'


def test_verified_plan_persists_phase_and_player_executes_its_exact_dose(client,seeded):
    from conftest import new_user_headers, grant_pro
    from test_personal_programs import _profile
    from backend.database.db import SessionLocal
    from backend.database.models import WorkoutLog
    from backend.core import clock
    from datetime import timedelta
    from sqlalchemy import update
    h=new_user_headers();grant_pro(client,h)
    def req(method,path,**kw):
        r=client.request(method,path,headers=h,**kw);assert r.status_code==200,r.text;return r.json()
    req('PUT','/api/profile',json=_profile(experience='advanced',sessions_per_week=2))
    p=req('POST','/api/programs/generate/preview',json={'goal':'gain_muscle','priority':'none','equipment':['Гантели','Гантель'],'cycle_weeks':4,'session_minutes':60})
    saved=req('POST','/api/programs',json={'name':'QA phased','adaptive':True,'cycle_weeks':4,'schedule':p['schedule'],'training_request':p['training_request'],'days':p['days']})
    pid=saved['id']; first=saved['days'][0]; second=saved['days'][1]
    assert first['planned_round']==1 and first['phase_label']==p['phase_plan'][0]['label']
    assert sum(i['sets'] for i in first['exercises'])<sum(i['sets'] for i in p['days'][0]['exercises'])
    def record(day,ago,round_number):
        w=req('POST','/api/workout-logs',json={'program_day_id':day['id'],'planned_round':round_number})['id']
        for i in day['exercises']:
            for n in range(1,i['sets']+1):
                body={'exercise_id':i['exercise_id'],'planned_item_id':i['planned_item_id'],'set_number':n,'weight_kg':10 if not i['is_bodyweight'] else 0}
                body.update({'duration_seconds':20} if i['unit']=='seconds' else {'reps':8})
                req('POST',f'/api/workout-logs/{w}/sets',json=body)
        assert req('POST',f'/api/workout-logs/{w}/complete',json={})['plan_completion']['status']=='complete'
        async def move():
            async with SessionLocal() as s:
                at=clock.now()-timedelta(days=ago)
                await s.execute(update(WorkoutLog).where(WorkoutLog.id==w).values(started_at=at-timedelta(minutes=20),completed_at=at))
                await s.commit()
        client.portal.call(move)
    record(first,4,1);record(second,3,1)
    current=next(x for x in req('GET','/api/programs') if x['id']==pid)
    assert current['cycle']['completed_rounds']==1
    assert current['days'][0]['planned_round']==2 and current['days'][0]['phase_label']==p['phase_plan'][1]['label']
    assert sum(i['sets'] for i in current['days'][0]['exercises'])==sum(i['sets'] for i in p['days'][0]['exercises'])
    feedback=req('GET',f'/api/programs/{pid}/days/{first["id"]}/feedback')
    assert any(f['code']=='phase_transition' for f in feedback)
    record(first,2,1) # a repeated old assignment is valid journal data, not another round
    current=next(x for x in req('GET','/api/programs') if x['id']==pid)
    assert current['cycle']['completed_by_day'][str(first['id'])]==1
    assert current['phase_prescriptions'][-1]['kind']=='review'


def test_past_workout_saves_the_assigned_phase_not_the_base_template(client,seeded):
    from conftest import new_user_headers,grant_pro
    from test_personal_programs import _profile
    from backend.core import clock
    from datetime import timedelta
    h=new_user_headers();grant_pro(client,h)
    def req(method,path,**kw):
        r=client.request(method,path,headers=h,**kw);assert r.status_code==200,r.text;return r.json()
    req('PUT','/api/profile',json=_profile(experience='advanced',sessions_per_week=2))
    p=req('POST','/api/programs/generate/preview',json={'goal':'gain_muscle','priority':'none','equipment':['Гантели','Гантель'],'cycle_weeks':4,'session_minutes':60})
    saved=req('POST','/api/programs',json={'name':'QA past phase','adaptive':True,'cycle_weeks':4,'schedule':p['schedule'],'training_request':p['training_request'],'days':p['days']})
    day=saved['days'][0];actual=[]
    for e in day['exercises']:
        for n in range(1,e['sets']+1):
            actual.append({'exercise_id':e['exercise_id'],'planned_item_id':e['planned_item_id'],'set_number':n,'weight_kg':10 if not e['is_bodyweight'] else 0,**({'duration_seconds':20} if e['unit']=='seconds' else {'reps':8})})
    req('POST','/api/workout-logs/past',json={'program_day_id':day['id'],'planned_round':1,'title':'Yesterday','day':(clock.today()-timedelta(days=1)).isoformat(),'start':'12:00','minutes':30,'sets':actual})
    current=next(p for p in req('GET','/api/programs') if p['id']==saved['id'])
    assert current['cycle']['completed_by_day'][str(day['id'])]==1
    assert current['days'][0]['planned_round']==2


def test_phase_starter_uses_only_observed_weights_and_keeps_unknown_slots_manual():
    from datetime import datetime, timedelta, timezone
    from backend.core.training_phases import phase_starter_weights, phase_observation_status
    now=datetime(2026,12,24,12,tzinfo=timezone.utc)
    observed={'at':now-timedelta(days=3),'prescribed_count':3,'prescribed_reps':'4-6',
        'sets':[{'number':n,'weight':kg,'reps':6,'duration':None,'assistance':None,'effort':'easy'} for n,kg in enumerate([80,70,65],1)]}
    assert phase_observation_status(observed)=='ok'
    assert phase_starter_weights(observed,2,'4-6',now,10,False)==[80,70]
    assert phase_starter_weights(observed,4,'4-6',now,10,False) is None
    assert phase_starter_weights(observed,4,'4-6',now,10,False,allow_partial=True)==[80,70,65,None]
    for row in observed['sets']:row['weight']=80
    assert phase_starter_weights(observed,4,'3-5',now,10,False)==[80]*4
    observed['sets'][0]['reps']=3  # new minimum alone is insufficient: missed old prescription
    assert phase_observation_status(observed)=='below_range'
    assert phase_starter_weights(observed,2,'3-5',now,10,False) is None
    observed['sets'][0]['reps']=6;observed['sets'][0]['effort']='hard'
    assert phase_observation_status(observed)=='hard'
    assert phase_starter_weights(observed,2,'4-6',now,10,False) is None
    observed['sets'][0]['effort']='easy';observed['sets'].pop()
    assert phase_observation_status(observed)=='insufficient'
    assert phase_starter_weights(observed,2,'4-6',now,10,False) is None
    observed['sets'].append({'number':3,'weight':80,'reps':6,'duration':None,'assistance':None,'effort':'easy'})
    observed['at']=now-timedelta(days=10)
    assert phase_starter_weights(observed,2,'4-6',now,10,False) is None
    observed['at']=now+timedelta(days=1)
    assert phase_starter_weights(observed,2,'4-6',now,10,False) is None
