from datetime import date
from backend.core import training_schedule as schedule

CONFIG={'kind':'weekly','weekdays':[0,2,4]}
MON=date(2026,12,21)
WED=date(2026,12,23)
THU=date(2026,12,24)
FRI=date(2026,12,25)
PROGRESS={'next_day_id':10,'completed_rounds':0,'completed_by_day':{10:0,11:0,12:0}}
STATE={'since':MON.isoformat(),'events':[]}


def test_new_plan_exposes_missed_slot_without_advancing_assignment():
    view=schedule.assignment_view(CONFIG,STATE,PROGRESS,THU)
    assert view['status']=='missed'
    assert view['due_date']==MON.isoformat()
    assert view['next_date']==FRI.isoformat()
    assert view['day_id']==10 and view['round']==1
    assert PROGRESS['completed_rounds']==0


def test_skip_keeps_assignment_and_records_event_without_mutating_input():
    state=schedule.defer_assignment(CONFIG,STATE,PROGRESS,MON,None,'skipped','uuid1',MON,10,1)
    view=schedule.assignment_view(CONFIG,state,PROGRESS,MON)
    assert view['status']=='upcoming' and view['due_date']==WED.isoformat()
    assert view['day_id']==10 and view['round']==1
    assert state['events'][0]['action']=='skipped'
    assert state['events'][0]['to']==WED.isoformat()
    assert STATE['events']==[]
    assert schedule.defer_assignment(CONFIG,state,PROGRESS,MON,None,'skipped','uuid1',MON,10,1)==state


def test_stale_assignment_cannot_skip_new_date():
    import pytest
    state=schedule.defer_assignment(CONFIG,STATE,PROGRESS,MON,None,'skipped','uuid1',MON,10,1)
    with pytest.raises(ValueError):
        schedule.defer_assignment(CONFIG,state,PROGRESS,WED,None,'skipped','uuid2',MON,10,1)


def test_partial_actual_work_preserves_recovery_and_legacy_does_not_invent_misses():
    view=schedule.assignment_view(CONFIG,STATE,PROGRESS,THU,last_completed=WED)
    assert view['due_date']==FRI.isoformat() and view['round']==1
    legacy=schedule.assignment_view(CONFIG,None,PROGRESS,THU)
    assert legacy['status']=='upcoming' and legacy['due_date']==FRI.isoformat()


def test_shift_schedule_skipping_never_places_makeup_into_work_week():
    config={'kind':'7_7','anchor':MON.isoformat(),'sessions':3}
    state=schedule.defer_assignment(config,STATE,PROGRESS,date(2026,12,27),None,'rescheduled','uuid2',MON,10,1)
    assert state['events'][0]['to']=='2027-01-04'


def test_card_performed_dates_only_count_accepted_complete_rounds():
    from datetime import datetime, timezone
    rows=[(10,datetime(2026,12,21,tzinfo=timezone.utc),'partial',1),
          (10,datetime(2026,12,22,tzinfo=timezone.utc),'complete',1),
          (10,datetime(2026,12,23,tzinfo=timezone.utc),'complete',1),
          (11,datetime(2026,12,24,tzinfo=timezone.utc),'substituted',1),
          (11,datetime(2026,12,25,tzinfo=timezone.utc),'complete',1)]
    result,_=schedule.cycle_progress([10,11],4,rows,timezone.utc,include_dates=True)
    assert result['performed_dates']==['2026-12-22','2026-12-25']
    assert result['completed_rounds']==1


def test_schedule_change_records_missed_calendar_date_and_does_not_change_round():
    other={'kind':'weekly','weekdays':[1,3]}
    state=schedule.change_assignment_schedule(CONFIG,other,STATE,PROGRESS,WED,None)
    assert state['events'][-1]['from']==MON.isoformat()
    assert state['events'][-1]['to']==THU.isoformat()
    assert state['events'][-1]['round']==1
    assert schedule.assignment_view(other,state,PROGRESS,WED)['day_id']==10
    assert schedule.change_assignment_schedule(other,other,state,PROGRESS,WED,None)==state


def test_assignment_defer_api_ownership_retry_and_real_journal(client,seeded):
    from conftest import grant_pro,new_user_headers
    from backend.core import clock
    from uuid import uuid4
    h,other=new_user_headers(),new_user_headers();grant_pro(client,h)
    def req(method,path,headers=h,**kwargs):
        r=client.request(method,path,headers=headers,**kwargs)
        assert r.status_code==200,r.text
        return r.json()
    today=clock.today()
    ex=req('GET','/api/exercises')[0]
    item={'exercise_id':ex['id'],'sets':2,'reps':'8','rest_seconds':60}
    p=req('POST','/api/programs',json={'adaptive':True,'cycle_weeks':4,'name':'QA calendar slot','schedule':{'kind':'weekly','weekdays':[today.weekday(),(today.weekday()+2)%7]},'days':[{'name':'A','exercises':[item]},{'name':'B','exercises':[item]}]})
    pid=p['id']; path=f'/api/programs/{pid}/assignment/defer'; a=p['schedule']['assignment']
    assert a['status']=='due' and a['round']==1
    body={'action':'skipped','day_id':a['day_id'],'round':a['round'],'due_date':a['due_date'],'client_request_id':str(uuid4())}
    assert client.post(path,headers=other,json=body).status_code==404
    before=req('GET','/api/workout-logs')
    updated=req('POST',path,json=body)
    assert updated['cycle']==p['cycle']
    assert updated['schedule']['assignment']['status']=='upcoming'
    assert len(updated['schedule']['assignment']['events'])==1
    assert req('POST',path,json=body)['schedule']['assignment']==updated['schedule']['assignment']
    assert client.post(path,headers=h,json={**body,'action':'rescheduled'}).status_code==409
    assert client.post(path,headers=h,json={**body,'client_request_id':str(uuid4())}).status_code==409
    assert req('GET','/api/workout-logs')==before
    # Actual training remains possible; an early session is an explicit user choice.
    log=req('POST','/api/workout-logs',json={'program_day_id':a['day_id']})['id']
    for n in (1,2):
        req('POST',f'/api/workout-logs/{log}/sets',json={'exercise_id':ex['id'],'set_number':n,'reps':8,'weight_kg':0})
    req('POST',f'/api/workout-logs/{log}/complete')
    refreshed=next(x for x in req('GET','/api/programs') if x['id']==pid)
    assert refreshed['cycle']['completed_by_day'][str(a['day_id'])]==1
    assert refreshed['cycle']['completed_rounds']==0
    assert refreshed['schedule']['assignment']['day_id']!=a['day_id']
    assert refreshed['schedule']['assignment']['performed_today'] is True
    assert len(refreshed['schedule']['assignment']['events'])==1


def test_open_workout_blocks_calendar_mutation(client,seeded):
    from conftest import grant_pro,new_user_headers
    from backend.core import clock
    from uuid import uuid4
    h=new_user_headers();grant_pro(client,h)
    ex=client.get('/api/exercises').json()[0]; today=clock.today()
    item={'exercise_id':ex['id'],'sets':2,'reps':'8','rest_seconds':60}
    res=client.post('/api/programs',headers=h,json={'adaptive':True,'cycle_weeks':4,'name':'QA open assignment','schedule':{'kind':'weekly','weekdays':[today.weekday(),(today.weekday()+2)%7]},'days':[{'name':'A','exercises':[item]},{'name':'B','exercises':[item]}]})
    assert res.status_code==200,res.text
    p=res.json();a=p['schedule']['assignment']
    log=client.post('/api/workout-logs',headers=h,json={'program_day_id':a['day_id']});assert log.status_code==200
    body={'action':'rescheduled','day_id':a['day_id'],'round':a['round'],'due_date':a['due_date'],'client_request_id':str(uuid4())}
    assert client.post(f'/api/programs/{p["id"]}/assignment/defer',headers=h,json=body).status_code==409
    assert client.put(f'/api/programs/{p["id"]}/schedule',headers=h,json={'kind':'weekly','weekdays':[(today.weekday()+1)%7,(today.weekday()+3)%7]}).status_code==409
    # Left unfinished yesterday: it is abandoned and no longer locks the calendar.
    from sqlalchemy import text
    from backend.database.db import SessionLocal
    async def abandon():
        async with SessionLocal() as session:
            await session.execute(text("UPDATE workout_logs SET started_at=started_at-interval '13 hours' WHERE completed_at IS NULL AND program_day_id IN (SELECT id FROM program_days WHERE program_id=:p)"),{'p':p['id']})
            await session.commit()
    client.portal.call(abandon)
    assert client.post(f'/api/programs/{p["id"]}/assignment/defer',headers=h,json=body).status_code==200
    logs=client.get('/api/workout-logs',headers=h).json()
    assert any(x['id']==log.json()['id'] and x['completed_at'] is None for x in logs)


def test_acknowledging_old_miss_does_not_skip_todays_available_slot():
    state=schedule.defer_assignment(CONFIG,STATE,PROGRESS,FRI,None,'skipped','uuid3',MON,10,1)
    assert state['events'][0]['to']==FRI.isoformat()
    assert schedule.assignment_view(CONFIG,state,PROGRESS,FRI)['status']=='due'
