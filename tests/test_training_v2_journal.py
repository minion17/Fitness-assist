from uuid import uuid4
from conftest import grant_pro, new_user_headers


def test_workout_requests_and_dose_are_not_confused_with_saved_session(client, seeded):
    h=new_user_headers(); grant_pro(client,h)
    e=next(row for row in client.get('/api/exercises').json() if row['source_id']=='Pushups')
    def post(path,body):
        r=client.post(path,headers=h,json=body); assert r.status_code==200,r.text; return r.json()
    item={'exercise_id':e['id'],'sets':2,'reps':'8-10','rest_seconds':90}
    p=post('/api/programs',{'name':'QA dose','adaptive':True,'cycle_weeks':4,'days':[{'name':name,'exercises':[item]} for name in ('A','B')]})
    d=p['days'][0]; request={'program_day_id':d['id'],'client_request_id':str(uuid4())}
    log=post('/api/workout-logs',request)['id']
    assert post('/api/workout-logs',request)['id']==log
    assert client.post('/api/workout-logs',headers=h,json={**request,'title':'Different'}).status_code==409
    s={'exercise_id':e['id'],'set_number':1,'reps':10,'weight_kg':0,'client_request_id':str(uuid4()),'planned_item_id':d['exercises'][0]['planned_item_id']}
    first=post(f'/api/workout-logs/{log}/sets',s)
    retry=post(f'/api/workout-logs/{log}/sets',s)
    assert retry['id']==first['id'] and retry['xp_awarded']==0
    assert client.post(f'/api/workout-logs/{log}/sets',headers=h,json={**s,'reps':11}).status_code==409
    assert client.post(f'/api/workout-logs/{log}/sets',headers=h,json={**s,'client_request_id':str(uuid4())}).status_code==409
    bad={**s,'client_request_id':str(uuid4()),'planned_item_id':p['days'][1]['exercises'][0]['planned_item_id']}
    assert client.post(f'/api/workout-logs/{log}/sets',headers=h,json=bad).status_code==422
    done=post(f'/api/workout-logs/{log}/complete',{})
    assert done['plan_completion']=={'status':'partial','planned_sets':2,'matched_sets':1,'substituted_sets':0}
    assert post(f'/api/workout-logs/{log}/sets',s)['id']==first['id'] # lost acknowledgement after session finished
    cycle=next(row for row in client.get('/api/programs',headers=h).json() if row['id']==p['id'])['cycle']
    assert cycle['completed_by_day'][str(d['id'])]==0 and cycle['next_day_id']==d['id']
    assert cycle['partial_sessions']==1
    assert len(client.get(f'/api/workout-logs/{log}',headers=h).json()['sets'])==1


def test_plan_coverage_rejects_duplicates_and_distinguishes_replacements():
    from types import SimpleNamespace as O
    from backend.core.training_completion import plan_completion
    item=O(id=12,exercise_id=10,sets=2,unit='reps')
    def s(n,ex=10,ref=12):return O(planned_item_id=ref,exercise_id=ex,set_number=n,reps=8,duration_seconds=None)
    assert plan_completion([item],[s(1),s(1)])['status']=='partial'
    assert plan_completion([item],[s(1),s(2)])['status']=='complete'
    assert plan_completion([item],[s(1),s(2,20)])=={'status':'substituted','planned_sets':2,'matched_sets':1,'substituted_sets':1}
    assert plan_completion([item],[s(1),s(2,20,None)])['status']=='partial'
    assert plan_completion([item,O(id=13,exercise_id=10,sets=1,unit='reps')],[s(1,10,None),s(2,10,None)])['matched_sets']==0


def test_cancel_set_by_request_prevents_ambiguous_replay(client,seeded):
    h=new_user_headers(); other=new_user_headers()
    e=next(row for row in client.get('/api/exercises').json() if row['source_id']=='Pushups')
    w=client.post('/api/workout-logs',headers=h,json={'client_request_id':str(uuid4())}).json()['id']
    key=str(uuid4()); path=f'/api/workout-logs/{w}/sets'; cancel=f'{path}/by-request/{key}'
    body={'exercise_id':e['id'],'set_number':1,'reps':10,'client_request_id':key}
    assert client.delete(cancel,headers=other).status_code==404
    assert client.delete(cancel,headers=h).status_code==200
    assert client.post(path,headers=h,json=body).status_code==410
    key2=str(uuid4()); body['client_request_id']=key2
    assert client.post(path,headers=h,json=body).status_code==200
    assert client.delete(f'{path}/by-request/{key2}',headers=h).status_code==200
    assert client.post(path,headers=h,json=body).status_code==410
    assert client.get(f'/api/workout-logs/{w}',headers=h).json()['sets']==[]


def test_concurrent_retries_create_one_log_and_one_set(client,seeded):
    from concurrent.futures import ThreadPoolExecutor
    h=new_user_headers();client.post('/api/auth',headers=h)
    e=next(row for row in client.get('/api/exercises').json() if row['source_id']=='Pushups')
    request={'title':'Concurrent test','client_request_id':str(uuid4())}
    def post(path,body):
        r=client.post(path,headers=h,json=body);assert r.status_code==200,r.text;return r.json()
    with ThreadPoolExecutor(max_workers=4) as pool:
        results=list(pool.map(lambda _:post('/api/workout-logs',request),range(4)))
    assert len({x['id'] for x in results})==1
    log=results[0]['id']
    request={'exercise_id':e['id'],'reps':8,'set_number':1,'client_request_id':str(uuid4())}
    with ThreadPoolExecutor(max_workers=4) as pool:
        sets=list(pool.map(lambda _:post(f'/api/workout-logs/{log}/sets',request),range(4)))
    assert len({x['id'] for x in sets})==1
    assert len(client.get(f'/api/workout-logs/{log}',headers=h).json()['sets'])==1
