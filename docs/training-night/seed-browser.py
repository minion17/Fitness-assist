"""Disposable dev preview only: real API, two signed calibration sessions."""
from datetime import datetime,timedelta,timezone
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend.api.main import app
from backend.core.config import settings
from backend.database.db import SessionLocal
from backend.database.models import User
from backend.seed.import_data import run
from sqlalchemy import update
import re,json
assert settings.dev_auth and not settings.bot_token and settings.database_url.endswith('/adaptive_training_browser')
user={'Authorization':'tma dev=-981'}
start=datetime.now(timezone.utc)-timedelta(days=6)
with TestClient(app,base_url='http://127.0.0.1:5197',client=('127.0.0.1',12345)) as c:
    def req(method,path,**kw):
        r=c.request(method,path,headers=user,**kw);assert r.status_code==200,(path,r.text);return r.json()
    c.portal.call(run)
    uid=req('POST','/api/auth')['id']
    async def pro():
        async with SessionLocal() as s:
            await s.execute(update(User).where(User.id==uid).values(pro_until=datetime.now(timezone.utc)+timedelta(days=30)));await s.commit()
    c.portal.call(pro)
    with patch('backend.core.clock.now',return_value=start):
        req('POST','/api/consent',json={'health':True})
        req('PUT','/api/profile',json={'sex':'male','birth_year':1996,'height_cm':180,'weight_kg':80,'goal':'muscle_gain','activity':'moderate','experience':'advanced','equipment':['barbell','bench','dumbbells','bodyweight'],'sessions_per_week':2,'session_minutes':60,'place':'gym_s'})
        p=req('POST','/api/programs/generate/preview',json={'goal':'gain_muscle','priority':'bench','equipment':['Штанга','Скамья','Стойки','Гантель','Гантели'],'cycle_weeks':4,'session_minutes':60,'barbell_step_kg':2.5,'benchmarks':{'bench':{'weight_kg':80,'reps':8}},'schedule':{'kind':'flexible','sessions':2}})
        save=req('POST','/api/programs',json={'name':'QA · персональный жим','adaptive':True,'activate':True,'cycle_weeks':4,'schedule':p['schedule'],'training_request':p['training_request'],'days':p['days']})
    for i,d in enumerate(save['days']):
        at=start+timedelta(days=i*3)
        with patch('backend.core.clock.now',return_value=at):
            lid=req('POST','/api/workout-logs',json={'program_day_id':d['id'],'planned_round':1,'started_at':(at-timedelta(minutes=40)).isoformat()})['id']
            for e in d['exercises']:
                reps=int(re.findall(r'\d+',e['reps'])[-1])
                for n in range(e['sets']):
                    w=(e.get('planned_weights') or [None]*e['sets'])[n]
                    if w is None:w=0 if e['is_bodyweight'] else 20
                    payload={'planned_item_id':e['planned_item_id'],'exercise_id':e['exercise_id'],'set_number':n+1,'weight_kg':w}
                    payload['duration_seconds' if e['unit']=='seconds' else 'reps']=reps
                    st=req('POST',f'/api/workout-logs/{lid}/sets',json=payload)
                    req('POST',f'/api/workout-logs/{lid}/sets/{st["id"]}/effort',json={'effort':'easy'})
            req('POST',f'/api/workout-logs/{lid}/complete')
    req('POST','/api/checkin',json={'sleep':1,'energy':2})
    first=save['days'][0]['id'];feedback=req('GET',f'/api/programs/{save["id"]}/days/{first}/feedback')
    assert any('Подходов стало больше' in f['message'] and f['next_target'] is None for f in feedback),feedback
    print(json.dumps({'synthetic_dev':981,'program_id':save['id'],'day_id':first,'feedback':feedback},ensure_ascii=False))
