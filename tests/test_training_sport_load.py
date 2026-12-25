"""Synthetic intake, not observed athlete outcomes."""
from unittest import TestCase
from test_training_intent import catalog, profile
from backend.core.training_intent import build_preview
from backend.core.training_quality import ROLE_BY_SOURCE, adaptive_minutes

GEAR={"Штанга","Стойки","Скамья","Гантели","Гантель","Турник","Брусья","Резина"}
ROWS=catalog()
def preview(priority="bench", level="advanced", days=3, minutes=60, goal="gain_muscle", **kwargs):
    return build_preview(profile(level,days,minutes),ROWS,goal=goal,priority=priority,equipment=GEAR,
        barbell_step_kg=2.5,benchmarks={"bench":{"weight_kg":90,"reps":6}},**kwargs)
def items(plan):
    return [i for d in plan["days"] for i in d["exercises"]]
def dose(plan, roles=None):
    return sum(i["sets"] for i in items(plan) if roles is None or ROLE_BY_SOURCE[i["source_id"]] in roles)

class SportLoadTests(TestCase):
    def test_hard_running_trims_lower_body_without_changing_bench(self):
        base=preview()
        plan=preview(athlete_load={"hard_sessions":{"running":3}})
        self.assertLess(dose(plan,{"knee","hip","hamstrings","glutes","calves"}),dose(base,{"knee","hip","hamstrings","glutes","calves"}))
        self.assertEqual([i for i in items(plan) if i["priority"]],[i for i in items(base) if i["priority"]])
        self.assertEqual(len(plan["days"]),len(base["days"]))
        self.assertIn("concurrent_load",{x["code"] for x in plan["quality"]["limitations"]})

    def test_boxing_and_work_reduce_total_volume_preserve_competition_lifts(self):
        base=preview(priority="powerlifting")
        plan=preview(priority="powerlifting",athlete_load={"hard_sessions":{"combat":1,"physical_work":2}})
        self.assertLess(dose(plan),dose(base))
        self.assertEqual([x["source_id"] for x in items(plan) if x["priority"]],[x["source_id"] for x in items(base) if x["priority"]])
        for d in plan["days"]:
            self.assertEqual(d["estimated_minutes"],adaptive_minutes(d["exercises"]))
            for i in d["exercises"]:
                if i.get("planned_weights") is not None:self.assertEqual(len(i["planned_weights"]),i["sets"])

    def test_history_is_not_treated_as_a_goal_or_required_minimum(self):
        base=preview()
        low=preview(athlete_load={"recent_strength_days":1,"recent_working_sets":12})
        high=preview(athlete_load={"recent_strength_days":5,"recent_working_sets":150})
        self.assertLess(dose(low),dose(base))
        self.assertLessEqual(dose(low),12 if len(items(low))<=12 else len(items(low))+sum(i["priority"] for i in items(low)))
        self.assertEqual(dose(high),dose(base))
        self.assertIn("strength_history",{x["code"] for x in low["quality"]["limitations"]})

    def test_unknown_or_one_hard_day_does_not_reduce_automatically(self):
        base=preview()
        for data in ({},{"hard_sessions":{"running":0}},{"hard_sessions":{"running":1}}):
            p=preview(athlete_load=data)
            self.assertEqual(p["days"],base["days"])
            self.assertEqual(p["phase_plan"],base["phase_plan"])

    def test_matrix_preserves_original_movements_and_no_load_increase(self):
        for priority in ("none","bench","powerlifting"):
            for level in ("beginner","intermediate","advanced"):
                for days in (2,3,4):
                    p=preview(priority,level,days)
                    for load in ({"hard_sessions":{"running":3}},{"hard_sessions":{"combat":3}},{"recent_strength_days":0,"recent_working_sets":0}):
                        with self.subTest(priority=priority,level=level,days=days,load=load):
                            q=preview(priority,level,days,athlete_load=load)
                            self.assertEqual([x["source_id"] for x in items(q)],[x["source_id"] for x in items(p)])
                            for before,after in zip(items(p),items(q)):
                                self.assertLessEqual(after["sets"],before["sets"])
                                self.assertEqual(after["reps"],before["reps"])
                                self.assertEqual(after["rest_seconds"],before["rest_seconds"])
                                if after.get("planned_weights") is not None:self.assertEqual(after["planned_weights"],before["planned_weights"][:after["sets"]])

def test_verified_intake_roundtrip(client,seeded):
    from conftest import new_user_headers,grant_pro
    from test_personal_programs import _profile
    h=new_user_headers();grant_pro(client,h)
    def req(method,path,**kw):
        r=client.request(method,path,headers=h,**kw)
        assert r.status_code==200,r.text
        return r.json()
    req("PUT","/api/profile",json=_profile(experience="advanced",sessions_per_week=3))
    data={"hard_sessions":{"running":3},"recent_strength_days":2,"recent_working_sets":18}
    request={"goal":"gain_muscle","priority":"bench","equipment":sorted(GEAR),"session_minutes":60,
             "cycle_weeks":8,"barbell_step_kg":2.5,"benchmarks":{"bench":{"weight_kg":90,"reps":6}},"athlete_load":data}
    plan=req("POST","/api/programs/generate/preview",json=request)
    assert plan["training_request"]["athlete_load"]==data
    saved=req("POST","/api/programs",json={"name":"QA concurrent training","adaptive":True,"cycle_weeks":8,
        "schedule":plan["schedule"],"training_request":plan["training_request"],"days":plan["days"]})
    assert saved["training_context"]["request"]["athlete_load"]==data
    prof=req("GET","/api/profile")
    assert prof["training_intake"]["athlete_load"]==data
    for bad in ({"hard_sessions":{"running":8}},{"hard_sessions":{"fake":3}},{"recent_working_sets":-1},{"recent_strength_days":0,"recent_working_sets":12}):
        r=client.post("/api/programs/generate/preview",headers=h,json={**request,"athlete_load":bad})
        assert r.status_code==422,r.text

def test_preview_entry_point_validates_load_and_exposes_exact_verified_request():
    from backend.api.main import TrainingPreviewIn,compute_training_preview
    from pydantic import ValidationError
    import pytest
    p=profile("advanced",3,60)
    base={"goal":"gain_muscle","priority":"bench","equipment":sorted(GEAR),"session_minutes":60,
          "cycle_weeks":8,"barbell_step_kg":2.5,"benchmarks":{"bench":{"weight_kg":90,"reps":6}}}
    load={"hard_sessions":{"running":3},"recent_strength_days":2,"recent_working_sets":18}
    plan=compute_training_preview(p,ROWS,TrainingPreviewIn(**base,athlete_load=load),"UTC")
    assert plan["training_request"]["athlete_load"]==load
    assert "strength_history" in {x["code"] for x in plan["quality"]["limitations"]}
    assert "calendar_volume" in plan["quality"]
    for bad in ({"hard_sessions":{"running":8}},{"hard_sessions":{"unknown":2}},{"hard_sessions":{"combat":True}},
                {"recent_working_sets":-1},{"recent_strength_days":0,"recent_working_sets":12}):
        with pytest.raises(ValidationError):
            TrainingPreviewIn(**base,athlete_load=bad)
    old=compute_training_preview(p,ROWS,TrainingPreviewIn(**base),"UTC")
    assert "athlete_load" not in old["training_request"]
