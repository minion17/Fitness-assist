"""Cardio integration: real owned activity and strength journal, no readiness diagnosis."""
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

from conftest import grant_pro, new_user_headers

NOW=datetime(2026, 9, 15, 15, tzinfo=timezone.utc)
SQUAT='Barbell_Squat'
BENCH='Barbell_Bench_Press_-_Medium_Grip'


def test_recent_verified_cardio_only_holds_matching_lower_body_progression(client, seeded):
    owner, other = new_user_headers(), new_user_headers()
    for headers in (owner,other):
        grant_pro(client,headers)
        assert client.post('/api/consent',headers=headers,json={'health':False}).status_code==200
    exercises={e['source_id']:e['id'] for e in client.get('/api/exercises').json() if e.get('source_id')}
    squat,bench=exercises[SQUAT],exercises[BENCH]
    def req(method,path,headers=owner,**kw):
        r=client.request(method,path,headers=headers,**kw)
        assert r.status_code==200,(path,r.text)
        return r.json()
    items=[dict(exercise_id=i,sets=2,reps='6-8',rest_seconds=120,load_step_kg=2.5) for i in (squat,bench)]
    with patch('backend.core.clock.now',return_value=NOW-timedelta(days=20)):
        p=req('POST','/api/programs',json=dict(name='QA legs and press',adaptive=True,cycle_weeks=4,
            schedule={'kind':'flexible','sessions':2},days=[dict(name=n,exercises=items) for n in ('A','B')]))
    day=p['days'][0]
    pid=p['id']; did=day['id']
    # Dated, full same-day prescriptions with explicit easy effort. Use real API writes.
    def strength(day,days):
        at=NOW-timedelta(days=days)
        with patch('backend.core.clock.now',return_value=at):
            log=req('POST','/api/workout-logs',json={'program_day_id':day['id'],'started_at':(at-timedelta(minutes=40)).isoformat()})['id']
            for e in day['exercises']:
                for i in (1,2):
                    s=req('POST',f'/api/workout-logs/{log}/sets',json={'planned_item_id':e['planned_item_id'],
                         'exercise_id':e['exercise_id'],'set_number':i,'weight_kg':80,'reps':8})
                    req('POST',f'/api/workout-logs/{log}/sets/{s["id"]}/effort',json={'effort':'easy'})
            req('POST',f'/api/workout-logs/{log}/complete')
    for days in (11,8,5,2):
        strength(day,days)
    for days in (10,7,4,1):
        strength(p['days'][1],days)
    path=f'/api/programs/{pid}/days/{did}/feedback'
    def feedback():
        rows={r['exercise_id']:r for r in req('GET',path)}
        assert rows[bench]['code']=='ready' and rows[bench]['next_target']['weight_kg']==82.5
        return rows[squat]
    def activity(end, minutes, rpe, activity='running_outdoor', headers=owner):
        payload={'request_id':str(uuid4()),'activity_id':activity,'started_at':(end-timedelta(minutes=minutes)).isoformat(),
                 'ended_at':end.isoformat(),'duration_seconds':minutes*60,'rpe':rpe}
        result=req('POST','/api/activity-sessions',headers=headers,json=payload)
        return payload,result
    with patch('backend.core.clock.now',return_value=NOW):
        assert feedback()['code']=='ready'
        block_path=f'/api/programs/{pid}/block-review'
        normal=req('GET',block_path)
        assert normal['completed']
        assert normal['draft']['days'][0]['exercises'][0]['planned_weights']==[82.5,82.5]
        # High-intensity but expired, another user's activity, low RPE, or tiny session
        # must not suppress the current owner's normal recommendation.
        activity(NOW-timedelta(hours=24),30,8)
        activity(NOW-timedelta(hours=4),30,8,headers=other)
        activity(NOW-timedelta(hours=3),25,6)
        activity(NOW-timedelta(hours=2),5,9)
        activity(NOW-timedelta(hours=5),30,9,activity='swimming_pool')
        assert feedback()['code']=='ready'
        payload,logged=activity(NOW-timedelta(hours=1),20,8)
        held=feedback()
        assert held['code']=='cardio_hold'
        assert held['next_target']=={'weight_kg':80,'reps':[8,8]}
        assert 'кардио' in held['message'].lower()
        review=req('GET',block_path)
        assert [e['code'] for e in review['days'][0]['exercises']]==['cardio_hold','ready']
        assert [e['planned_weights'] for e in review['draft']['days'][0]['exercises']]==[[80,80],[82.5,82.5]]
        assert req('POST','/api/activity-sessions',json=payload)['request_id']==logged['request_id']
        assert feedback()['next_target']==held['next_target']
        assert client.delete('/api/activity-sessions/'+str(logged['request_id']),headers=other).status_code==404
        assert feedback()['code']=='cardio_hold'
        deleted=client.delete('/api/activity-sessions/'+str(logged['request_id']),headers=owner)
        assert deleted.status_code in (200,204),deleted.text
        assert feedback()['code']=='ready'
        assert client.post('/api/activity-sessions',headers=owner,json=payload).status_code==409
        # At exactly 24h the product guard expires; no physiological recovery claim.
        _,latest=activity(NOW-timedelta(minutes=30),20,8)
        assert feedback()['code']=='cardio_hold'
        # Simulate lost general consent without deleting the test account and
        # existing records, so this explicitly tests the caller's access gate.
        from sqlalchemy import update
        from backend.database.db import SessionLocal
        from backend.database.models import User
        uid=req('POST','/api/auth')['id']
        async def revoke():
            async with SessionLocal() as s:
                await s.execute(update(User).where(User.id==uid).values(consent_at=None))
                await s.commit()
        client.portal.call(revoke)
        assert feedback()['code']=='ready'
        req('POST','/api/consent',json={'health':False})
        assert feedback()['code']=='cardio_hold'
    with patch('backend.core.clock.now',return_value=NOW+timedelta(hours=23,minutes=30)):
        assert feedback()['code']=='ready'


def test_block_review_holds_lower_feedback_without_erasing_upper_or_regression():
    from backend.core.training_feedback import decide
    from backend.core.training_block_review import build_block_review
    def item(exercise_id, hold=None):
        return dict(exercise_id=exercise_id,name=str(exercise_id),sets=2,reps='6-8',unit='reps',
                    load_step_kg=2.5,rest_seconds=120,hold_reason=hold)
    def event(exercise_id,days,effort='easy',weight=80):
        return {'exercise_id':exercise_id,'at':NOW-timedelta(days=days),
                'sets':[{'number':i,'weight':weight,'reps':8,'duration':None,'effort':effort} for i in (1,2)]}
    p={'name':'QA','cycle_weeks':4,'days':[{'id':1,'name':'A','exercises':[item(10,'cardio_hold'),item(11)]}]}
    history=[event(i,days) for i in (10,11) for days in (1,4)]
    result=build_block_review(p,{1:history},NOW,decide,completed=True,reached=False)
    assert [s['code'] for s in result['days'][0]['exercises']]==['cardio_hold','ready']
    assert [s['planned_weights'] for s in result['draft']['days'][0]['exercises']]==[[80,80],[82.5,82.5]]
    history[0]=event(10,1,'hard')
    result=build_block_review(p,{1:history},NOW,decide,completed=True,reached=False)
    assert result['days'][0]['exercises'][0]['code']=='hard'
    assert result['draft']['days'][0]['exercises'][0]['planned_weights']==[77.5,77.5]
