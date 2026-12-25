from datetime import timedelta


def row(reps=5, added=20, bw=90, assistance=None):
    return {"reps":reps,"weight_kg":added,"bodyweight_kg":bw,"duration_seconds":None,"assistance":assistance}


def test_more_external_weight_after_weight_loss_is_not_total_load_pr():
    from backend.core.streetlift_records import streetlift_record
    assert streetlift_record(row(added=25,bw=80),[row(added=20,bw=90)]) is None
    assert streetlift_record(row(added=32.5,bw=80),[row(added=20,bw=90)])=={
        "kind":"total_load","value":112.5,"previous":110.0,"reps":5,"added_weight_kg":32.5,"bodyweight_kg":80.0}


def test_unweighted_repetition_and_weighted_total_are_different_record_metrics():
    from backend.core.streetlift_records import streetlift_record
    assert streetlift_record(row(reps=9,added=0),[row(reps=8,added=0),row(reps=15,added=5)])=={"kind":"reps","value":9,"previous":8}
    assert streetlift_record(row(reps=6,added=30),[row(reps=5,added=20),row(reps=6,added=0)]) is None


def test_missing_or_nonfinite_bodymass_never_produces_a_weight_record():
    from backend.core.streetlift_records import streetlift_record
    for missing in (None,float("nan"),float("inf"),0,-1):
        assert streetlift_record(row(bw=missing),[row()]) is None
        assert streetlift_record(row(added=40),[row(bw=missing)]) is None
    assert streetlift_record(row(added=40,assistance="green"),[row()]) is None


def test_same_record_definition_for_undo():
    from backend.core.streetlift_records import streetlift_bests, has_new_streetlift_pr
    old=streetlift_bests([row(),row(reps=12,added=0)])
    assert not has_new_streetlift_pr(old,streetlift_bests([row(added=30,bw=80),row(reps=6,added=40),row(reps=12,added=0)]))
    assert has_new_streetlift_pr(old,streetlift_bests([row(added=32.5,bw=80)]))
    assert has_new_streetlift_pr(old,streetlift_bests([row(reps=13,added=0)]))


def test_weighted_pr_bodyweight_snapshot_api(client, seeded):
    from conftest import new_user_headers
    from backend.core import clock
    h,other=new_user_headers(),new_user_headers()
    def req(method,path,headers=h,**kw):
        r=client.request(method,path,headers=headers,**kw);assert r.status_code==200,r.text;return r.json()
    exercises=req("GET","/api/exercises")
    for source in ("Pullups","Parallel_Bar_Dip"):
        assert any(e["source_id"]==source for e in exercises)
    eid=next(e["id"] for e in exercises if e["source_id"]=="Pullups")
    yesterday=(clock.today()-timedelta(days=1)).isoformat()
    req("PUT","/api/measurements",json={"measured_on":yesterday,"weight_kg":90})
    old=req("POST","/api/workout-logs/past",json={
        "title":"QA prior weighted","day":yesterday,"start":"12:00","minutes":30,
        "sets":[{"exercise_id":eid,"set_number":1,"reps":5,"weight_kg":20}]})["id"]
    req("PUT","/api/measurements",json={"weight_kg":80})
    log=req("POST","/api/workout-logs",json={"title":"QA weighted"})["id"]
    def add(log,n,added,reps=5,headers=h):
        return req("POST",f"/api/workout-logs/{log}/sets",headers=headers,json={"exercise_id":eid,"set_number":n,"reps":reps,"weight_kg":added})
    assert add(log,1,25)["record"] is None  # external 25>20, total 105<110
    pr=add(log,2,32.5)
    assert pr["record"]["kind"]=="total_load" and pr["record"]["value"]==112.5
    assert pr["record"]["previous"]==110 and pr["record"]["reps"]==5
    assert req("GET",f"/api/workout-logs/{old}")["bodyweight_kg"]==90
    req("PUT","/api/measurements",json={"weight_kg":82})
    assert req("GET",f"/api/workout-logs/{log}")["bodyweight_kg"]==80
    assert client.get(f"/api/workout-logs/{old}",headers=other).status_code==404
    req("DELETE",f"/api/workout-logs/{log}/sets/{pr['id']}")
    stats=req("GET","/api/stats?days=7")
    exercise=next(e for e in stats["exercises"] if e["id"]==eid)
    assert exercise["load_mode"]=="added"
    day=next(p for p in exercise["points"] if p["date"]==clock.today().isoformat())
    assert day["kg"]==25 and day["bodyweight_kg"]==80 and day["total_kg"]==105
    # An account with only questionnaire weight is not considered weighed.
    unknown=req("POST","/api/workout-logs",headers=other,json={"title":"No measure"})["id"]
    assert req("GET",f"/api/workout-logs/{unknown}",headers=other)["bodyweight_kg"] is None
    assert add(unknown,1,20,headers=other)["record"] is None
    assert add(unknown,2,35,headers=other)["record"] is None
