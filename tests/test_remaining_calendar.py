from datetime import date
from types import SimpleNamespace as NS
from backend.core.training_phases import phase_plan

TODAY=date(2026,12,21)

def test_remaining_projection_respects_uneven_progress_and_future_reschedule():
    from backend.core.training_calendar_projection import remaining_calendar
    days=[{"id":1,"exercises":[{"source_id":"Barbell_Bench_Press_-_Medium_Grip","exercise_id":1,"sets":3,"reps":"4-6"}]},
          {"id":2,"exercises":[{"source_id":"Barbell_Bench_Press_-_Medium_Grip","exercise_id":1,"sets":2,"reps":"6-8"}]}]
    phases=phase_plan(8,"gain_muscle","advanced","bench")
    catalog={1:NS(primary_muscles=["chest"],secondary_muscles=["triceps"])}
    result=remaining_calendar(days,8,phases,{1:6,2:5},{"kind":"7_7","anchor":"2026-12-21","sessions":2},TODAY,"2027-01-04",catalog)
    assert result["completed_sessions"]==11 and result["planned_sessions"]==16
    assert sum(w["sessions"] for w in result["weeks"])==5
    assert result["weeks"][0]["sessions"]==0 and result["weeks"][1]["sessions"]==0
    # First pending session is B in round 6; A is already performed.
    first=next(w for w in result["weeks"] if w["sessions"])
    assert first["rounds"]==[6,7]
    assert first["total_working_sets"]==5
    assert first["primary_sets"]=={"chest":5}
    assert "Силовая практика" in first["phase_labels"]
    assert result["weeks"][-1]["rounds"]==[8]

def test_completed_program_has_no_fictitious_future_work():
    from backend.core.training_calendar_projection import remaining_calendar
    d=[{"id":1,"exercises":[]}]
    r=remaining_calendar(d,4,[],{1:4},{"kind":"flexible","sessions":2,"anchor":TODAY.isoformat()},TODAY,None,{})
    assert r=={"completed_sessions":4,"planned_sessions":4,"weeks":[]}

def test_saved_calendar_api_uses_actual_program_and_is_private(client, seeded):
    from conftest import grant_pro,new_user_headers
    from test_personal_programs import _profile
    h,other=new_user_headers(),new_user_headers();grant_pro(client,h)
    def req(method,path,**kw):
        r=client.request(method,path,headers=h,**kw);assert r.status_code==200,r.text;return r.json()
    req("PUT","/api/profile",json=_profile(sessions_per_week=2,experience="advanced"))
    plan=req("POST","/api/programs/generate/preview",json={"goal":"gain_muscle","priority":"bench","cycle_weeks":8,
              "equipment":["Штанга","Стойки","Скамья"],"session_minutes":60})
    saved=req("POST","/api/programs",json={"name":"QA remaining","adaptive":True,"cycle_weeks":8,
               "schedule":plan["schedule"],"training_request":plan["training_request"],"days":plan["days"]})
    path=f"/api/programs/{saved['id']}/calendar"
    forecast=req("GET",path)
    assert forecast["completed_sessions"]==0 and forecast["planned_sessions"]==16
    assert sum(w["sessions"] for w in forecast["weeks"])==16
    assert client.get(path,headers=other).status_code==404
    assert req("GET",path)==forecast
