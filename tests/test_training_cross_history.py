from datetime import datetime,timedelta,timezone
from types import SimpleNamespace as NS
NOW=datetime(2026,12,25,10,tzinfo=timezone.utc)
P={"exercise_id":1,"sets":3,"reps":"6-8","unit":"reps","rest_seconds":150,"superset":None,"notes":"Рабочий день","planned_weights":[80,80,80]}
def log(offset=3,**changes):
    snapshot={**P,"planned_item_id":20,**changes}
    sets=[NS(exercise_id=1,planned_item_id=20,set_number=i,reps=8,duration_seconds=None,weight_kg=80,assistance=None,effort="easy") for i in range(1,4)]
    return NS(completed_at=NOW-timedelta(days=offset),plan_snapshot=[snapshot],sets=sets,effort=None,bodyweight_kg=None)

def test_cross_history_requires_exact_prescription_and_actual_slots():
    from backend.core.training_cross_history import comparable_cross_history
    good=log()
    assert len(comparable_cross_history(P,[good],NOW))==1
    for bad in (log(reps="4-6"),log(rest_seconds=90),log(notes="Лёгкий день"),log(superset=1),log(planned_weights=[70]*3),log(sets=2)):
        assert comparable_cross_history(P,[bad],NOW)==[]
    no_notes=log(); del no_notes.plan_snapshot[0]["notes"]
    partial=log(); partial.sets.pop()
    substituted=log(); substituted.sets[0].exercise_id=2
    legacy=log(); legacy.plan_snapshot=None
    for bad in (no_notes,partial,substituted,legacy,log(offset=-1)):
        assert comparable_cross_history(P,[bad],NOW)==[]

def test_cross_slot_never_replaces_current_incomplete_or_hard_session():
    from backend.core.training_cross_history import local_observation_allows_cross
    event={"sets":[{"number":n,"reps":8,"weight":80,"duration":None,"effort":"easy"} for n in range(1,4)]}
    assert local_observation_allows_cross([event],3)
    assert not local_observation_allows_cross([],3)
    assert not local_observation_allows_cross([event,event],3)
    assert not local_observation_allows_cross([{"sets":event["sets"][:-1]}],3)
    event["sets"][0]["effort"]="hard"
    assert not local_observation_allows_cross([event],3)


def test_owned_cross_day_snapshot_is_used_via_api(client,seeded):
    from conftest import grant_pro,new_user_headers
    from test_personal_programs import _profile
    from backend.core import clock
    h=new_user_headers();grant_pro(client,h)
    def req(method,path,**kw):
        result=client.request(method,path,headers=h,**kw)
        assert result.status_code==200,result.text
        return result.json()
    req('PUT','/api/profile',json=_profile(experience='beginner',sessions_per_week=2,session_minutes=30))
    p=req('POST','/api/programs/generate/preview',json={'goal':'gain_muscle','priority':'none','equipment':['Гантели','Гантель','Скамья'],'cycle_weeks':4,'session_minutes':30})
    saved=req('POST','/api/programs',json={'name':'QA comparable slots','adaptive':True,'cycle_weeks':4,'schedule':p['schedule'],'training_request':p['training_request'],'days':p['days']})
    a,b=saved['days']
    def key(e):return tuple(str(e.get(k)) for k in ('exercise_id','sets','reps','unit','rest_seconds','superset','notes','planned_weights'))
    first,second=next((x,y) for x in a['exercises'] for y in b['exercises'] if key(x)==key(y) and x['unit']=='reps')
    def record(day,item,days):
        end=clock.now()-timedelta(days=days)
        lid=req('POST','/api/workout-logs',json={'program_day_id':day['id'],'started_at':(end-timedelta(minutes=20)).isoformat(),'planned_round':1})['id']
        high=int(item['reps'].split('-')[-1])
        for i in range(1,item['sets']+1):
            s=req('POST',f'/api/workout-logs/{lid}/sets',json={'exercise_id':item['exercise_id'],'planned_item_id':item['planned_item_id'],'set_number':i,'reps':high,'weight_kg':10})
            req('POST',f'/api/workout-logs/{lid}/sets/{s["id"]}/effort',json={'effort':'easy'})
        req('POST',f'/api/workout-logs/{lid}/complete',json={'completed_at':end.isoformat()})
    record(a,first,4);record(b,second,1)
    result=req('GET',f'/api/programs/{saved["id"]}/days/{b["id"]}/feedback')
    item=next(e for e in result if e['exercise_id']==second['exercise_id'])
    assert 'сопоставимая запись другого назначения' in item['message'],item
    assert client.get(f'/api/programs/{saved["id"]}/days/{b["id"]}/feedback',headers=new_user_headers()).status_code==404
