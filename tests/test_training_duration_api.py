from datetime import timedelta
from conftest import grant_pro, new_user_headers
from test_personal_programs import _profile
from backend.core import clock


def test_personal_phase_duration_history_uses_completed_live_logs_only(client,seeded):
    h=new_user_headers();grant_pro(client,h)
    def req(method,path,**kw):
        r=client.request(method,path,headers=h,**kw);assert r.status_code==200,r.text;return r.json()
    req('PUT','/api/profile',json=_profile(experience='advanced',sessions_per_week=2))
    preview=req('POST','/api/programs/generate/preview',json={'goal':'gain_muscle','priority':'none','equipment':['Гантели','Гантель'],'cycle_weeks':4,'session_minutes':60})
    saved=req('POST','/api/programs',json={'name':'QA timing','adaptive':True,'cycle_weeks':4,'schedule':preview['schedule'],'training_request':preview['training_request'],'days':preview['days']})
    day=saved['days'][0]
    actual=[{'exercise_id':e['exercise_id'],'planned_item_id':e['planned_item_id'],'set_number':n,'weight_kg':0,
             **({'duration_seconds':20} if e['unit']=='seconds' else {'reps':8})}
            for e in day['exercises'] for n in range(1,e['sets']+1)]
    now=clock.now()
    def record(minutes,offset,partial=False):
        end=now-timedelta(hours=offset)
        w=req('POST','/api/workout-logs',json={'program_day_id':day['id'],'planned_round':1,'started_at':(end-timedelta(minutes=minutes)).isoformat()})['id']
        for s in actual[:1] if partial else actual:
            req('POST',f'/api/workout-logs/{w}/sets',json=s)
        d=req('POST',f'/api/workout-logs/{w}/complete',json={'completed_at':end.isoformat()})
        assert d['plan_completion']['status']==('partial' if partial else 'complete')
    record(30,12);record(40,9);record(50,6)
    record(80,3,partial=True)
    req('POST','/api/workout-logs/past',json={'program_day_id':day['id'],'planned_round':1,'title':'Manual entry','day':(clock.today()-timedelta(days=1)).isoformat(),'start':'12:00','minutes':90,'sets':actual})
    current=next(p for p in req('GET','/api/programs') if p['id']==saved['id'])
    phase=current['phase_prescriptions'][0]['days'][0]
    assert phase['estimated_minutes']==day['estimated_minutes']
    assert phase['duration_history']=={'sample_count':3,'last_minutes':50,'median_minutes':40,'min_minutes':30,'max_minutes':50}
    working=current['phase_prescriptions'][1]['days'][0]
    assert 'duration_history' not in working
    assert saved['id'] not in {p['id'] for p in client.get('/api/programs',headers=new_user_headers()).json()}
