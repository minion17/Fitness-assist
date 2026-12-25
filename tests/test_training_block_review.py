from datetime import datetime, timedelta, timezone
from backend.core.training_block_review import review_item, build_block_review

NOW=datetime(2026,12,22,12,tzinfo=timezone.utc)

def item(**changes):
    return dict(exercise_id=40,name="Жим",source_id="Barbell_Bench_Press",equipment=["Штанга"],sets=3,reps="6-8",rest_seconds=120,unit="reps",superset=None,load_step_kg=2.5,**changes)

def event(days, kg, reps=8, effort="easy", n=3, label=None):
    return {"at":NOW-timedelta(days=days),"sets":[dict(number=i,reps=reps,duration=None,weight=kg,effort=effort,assistance=label) for i in range(1,n+1)]}

def decide_stub(reps,count,events,now,**kwargs):
    return {"code":"ready","message":"Два занятия с запасом", "next_target":{"weight_kg":62.5,"reps":[6]*count}}

def test_reliable_improvement_and_next_draft():
    out=review_item(item(),[event(24,50),event(4,60),event(1,60)],NOW,decide_stub)
    assert out["trend"]=="more_weight"
    assert out["first"]["weight_kg"]==50 and out["last"]["weight_kg"]==60
    assert out["draft"]["planned_weights"]==[62.5]*3
    assert out["draft"]["reps"]=="6-8"
    assert out["draft"]["load_step_kg"]==2.5

def test_partial_latest_cannot_use_old_load_or_increase():
    out=review_item(item(),[event(10,50),event(4,60),event(1,65,n=1)],NOW,decide_stub)
    assert out["code"]=="insufficient"
    assert out["last"] is None and out["draft"]["planned_weights"] is None

def test_stale_session_reviews_history_but_does_not_prescribe():
    out=review_item(item(),[event(24,50),event(8,60)],NOW,decide_stub)
    assert out["trend"]=="more_weight"
    assert out["code"]=="return" and out["draft"]["planned_weights"] is None

def test_zero_weight_in_gym_is_not_bodyweight_evidence():
    out=review_item(item(),[event(4,0),event(1,0)],NOW,decide_stub)
    assert out["last"] is None and out["draft"]["planned_weights"] is None

def test_changed_assistance_is_not_comparable_or_kg_progress():
    x=item(); x.update(source_id="Band_Assisted_Pull-Up",equipment=["Резина"])
    out=review_item(x,[event(4,0,label="green foot"),event(1,0,label="red knee")],NOW,decide_stub)
    assert out["trend"]=="not_comparable" and out["draft"]["planned_weights"] is None

def test_future_duplicate_date_and_ambiguous_set_do_not_increase():
    out=review_item(item(),[event(-1,100),event(1,60),event(1,60)],NOW,decide_stub)
    assert out["trend"]=="not_comparable"
    assert out["draft"]["planned_weights"]==[60]*3

def test_repeated_hard_sessions_reduce_volume_not_increase_weight():
    out=review_item(item(),[event(4,60,effort="hard"),event(1,60,effort="hard")],NOW,decide_stub)
    assert out["code"]=="recovery"
    assert out["draft"]["sets"]==2
    assert out["draft"]["planned_weights"] is None

def test_timed_item_does_not_get_weight_prescription():
    x=item();x.update(unit="seconds",reps="30")
    out=review_item(x,[event(4,60),event(1,60)],NOW,decide_stub)
    assert out["code"]=="not_comparable" and out["draft"]["planned_weights"] is None

def test_reached_goal_requires_new_goal_instead_of_old_target_clone():
    p=dict(id=1,name="План",cycle_weeks=4,schedule={"kind":"2_2","anchor":"2026-12-21"},
           strength_target={"exercise_id":40,"weight_kg":60,"reps":8},days=[dict(id=1,name="A",exercises=[item()])])
    r=build_block_review(p,{1:[dict(exercise_id=40,**event(1,60))]},NOW,decide_stub,completed=False,reached=True)
    assert r["goal_reached"] and r["draft"] is None

def test_new_block_preserves_schedule_and_unreached_target_without_day_id():
    p=dict(id=1,name="План",cycle_weeks=4,schedule={"kind":"2_2","anchor":"2026-12-21"},
           strength_target={"exercise_id":40,"weight_kg":100,"reps":1},days=[dict(id=1,name="A",exercises=[item()])])
    r=build_block_review(p,{1:[dict(exercise_id=40,**event(d,k)) for d,k in [(4,60),(1,60)]]},NOW,decide_stub,completed=True,reached=False)
    assert r["draft"]["schedule"]==p["schedule"] and r["draft"]["strength_target"]==p["strength_target"]
    assert "id" not in r["draft"]["days"][0] and "training_intake" not in r["draft"]
    assert r["draft"]["days"][0]["exercises"][0]["planned_weights"]==[62.5]*3

def test_mixed_weight_and_rep_change_does_not_assert_strength_gain():
    out=review_item(item(),[event(20,50,10),event(1,60,6)],NOW,decide_stub)
    assert out["trend"]=="not_comparable"

def test_no_weights_are_invented_for_uniform_bodyweight_logs():
    x=item();x.update(source_id="Pushups",equipment=[],is_bodyweight=True)
    def decide_body(reps,count,events,now,**kw):
        return {"code":"bodyweight","message":"9 повторов","next_target":{"weight_kg":0,"reps":[9]*count}}
    out=review_item(x,[event(4,0),event(1,0)],NOW,decide_body)
    assert out["draft"]["reps"]=="9" and out["draft"]["planned_weights"]==[0]*3

def test_default_weekly_calendar_block_keeps_comparable_seven_day_intervals():
    p=dict(id=1,name="План",cycle_weeks=4,schedule=None,
           strength_target=None,days=[dict(id=1,name="A",exercises=[item()])])
    r=build_block_review(p,{1:[dict(exercise_id=40,**event(d,k)) for d,k in [(14,60),(7,60)]]},
                         NOW,decide_stub,completed=True,reached=False)
    assert r["draft"]["days"][0]["exercises"][0]["planned_weights"]==[62.5]*3


def test_mixed_snapshot_trend_preserves_corresponding_slot_not_average():
    from backend.core.training_feedback import decide
    earlier=event(4,50); later=event(1,60)
    for e,weights in [(earlier,[60,55,50]),(later,[65,55,50])]:
        for s,w in zip(e['sets'],weights):s['weight']=w
    out=review_item(item(),[earlier,later],NOW,decide)
    assert out['trend']=='more_weight'
    assert out['last']['sets']==[{'number':1,'weight_kg':65,'reps':8},{'number':2,'weight_kg':55,'reps':8},{'number':3,'weight_kg':50,'reps':8}]
    assert out['draft']['planned_weights']==[65,57.5,52.5]
    later['sets'][1]['weight']=50
    assert review_item(item(),[earlier,later],NOW,decide)['trend']=='not_comparable'


def test_weighted_pullup_unknown_session_bodyweight_is_not_comparable():
    from backend.core.training_feedback import decide
    x=item(); x.update(source_id='Pullups',equipment=[],is_bodyweight=True)
    out=review_item(x,[event(4,15),event(1,20)],NOW,decide)
    assert out['trend']=='not_comparable' and out['draft']['planned_weights'] is None


def test_weighted_pullups_compare_observed_combined_mass_but_do_not_progress_on_changed_mass():
    from backend.core.training_feedback import decide
    x=item(); x.update(source_id='Pullups',equipment=[],is_bodyweight=True)
    out=review_item(x,[dict(event(4,20),bodyweight_kg=80),dict(event(1,15),bodyweight_kg=85)],NOW,decide)
    assert out['trend']=='stable' and out['draft']['planned_weights'] is None
