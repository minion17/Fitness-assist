import json
from pathlib import Path
from types import SimpleNamespace as Obj
import unittest

from backend.core.training_intent import build_preview, IntentError

CONTENT = Path(__file__).resolve().parents[1] / "content" / "exercises"

def catalog():
    rows = {}
    for filename in ("exercises.json", "translated_exercises.json"):
        for r in json.loads((CONTENT / filename).read_text()):
            i = len(rows)+1
            base = dict(category=None, primary_muscles=[], mechanic=None, images=[], equipment=[], difficulty="beginner")
            rows.setdefault(r.get("source_id") or r["name"], Obj(**(base | r | {"id":i,"owner_user_id":None})))
    return list(rows.values())

def profile(level="beginner", days=3, minutes=45, injury=None):
    return Obj(experience=level, equipment=["barbell"], training_days=[],
               sessions_per_week=days, session_minutes=minutes, goal="muscle_gain", injury=injury, focus=[])

class IntentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = catalog()
        cls.by_id = {x.id:x for x in cls.rows}

    def build(self, p, gear, priority="none", goal="gain_muscle"):
        return build_preview(p,self.rows,goal=goal,priority=priority,equipment=set(gear))

    def test_machine_quantity_does_not_grant_unconfirmed_equipment(self):
        for level in ('none','few','enough','many'):
            plan=build_preview(profile(),self.rows,goal='maintain',priority='none',equipment={'Блок','Тренажёр','Гиря'},machine_access={'level':level,'types':[]})
            for day in plan['days']:
                for item in day['exercises']:
                    self.assertFalse(set(self.by_id[item['exercise_id']].equipment or []) & {'Блок','Тренажёр'})

    def test_confirmed_leg_press_and_upper_pulley_do_not_authorize_other_machines(self):
        plan=build_preview(profile(),self.rows,goal='gain_muscle',priority='none',equipment={'Гиря'},machine_access={'level':'many','types':['leg_press','lat_pulldown']})
        machine_sources={item['source_id'] for day in plan['days'] for item in day['exercises'] if set(self.by_id[item['exercise_id']].equipment or []) & {'Блок','Тренажёр'}}
        self.assertIn('Leg_Press',machine_sources)
        self.assertTrue(machine_sources <= {'Leg_Press','Wide-Grip_Lat_Pulldown','Close-Grip_Front_Lat_Pulldown'})

    def test_machine_none_rejects_contradictory_types(self):
        with self.assertRaises(IntentError):
            build_preview(profile(),self.rows,goal='maintain',priority='none',equipment=set(),machine_access={'level':'none','types':['leg_press']})

    def test_bench_prescription_depends_on_recent_set_not_goal(self):
        def first(kg):
            x = build_preview(profile(), self.rows, goal="maintain", priority="bench",
                equipment={"Штанга","Скамья","Стойки"}, target_weight_kg=100,
                target_reps=1, barbell_step_kg=2.5,
                benchmarks={"bench":{"reps":8,"weight_kg":kg}})
            return x["days"][0]["exercises"][0]["planned_weights"][0]
        self.assertLess(first(40), first(75))
        self.assertLessEqual(first(40), 40)
        self.assertLessEqual(first(75), 75)

    def test_powerlifting_does_not_borrow_one_benchmark_for_another(self):
        x = build_preview(profile(), self.rows, goal="maintain", priority="powerlifting",
            equipment={"Штанга","Скамья","Стойки"}, barbell_step_kg=2.5,
            benchmarks={"bench":{"reps":8,"weight_kg":40},"deadlift":{"reps":6,"weight_kg":100}})
        items = {i["source_id"]:i for d in x["days"] for i in d["exercises"] if i["priority"]}
        self.assertIsNone(items["Barbell_Squat"].get("planned_weights"))
        self.assertLess(items["Barbell_Bench_Press_-_Medium_Grip"]["planned_weights"][0],
                        items["Barbell_Deadlift"]["planned_weights"][0])

    def test_known_zero_pullup_selects_assisted_path(self):
        x = build_preview(profile(), self.rows, goal="maintain", priority="pullups",
            equipment={"Турник","Резина"}, benchmarks={"pullups":{"reps":0}})
        self.assertEqual(x["days"][0]["exercises"][0]["source_id"],"Band_Assisted_Pull-Up")

    def test_base_three_goals_and_recomposition(self):
        for goal in ("lose_fat","gain_muscle","maintain","recompose"):
            with self.subTest(goal=goal):
                x = self.build(profile(days=2), [], goal=goal)
                self.assertEqual(len(x["days"]),2)
                self.assertEqual(x["goal"],goal)
                self.assertTrue(all(i["rest_seconds"]>=60 for d in x["days"] for i in d["exercises"]))

    def test_does_not_infer_bench_rack_ez_or_dips(self):
        x = self.build(profile(level="intermediate"), ["Штанга","Турник"])
        for d in x["days"]:
            for i in d["exercises"]:
                self.assertLessEqual(set(self.by_id[i["exercise_id"]].equipment),
                                     {"Штанга","Турник","Собственный вес","Коврик"})

    def test_bench_stays_exact_and_extra_to_goal(self):
        x = self.build(profile(), ["Штанга","Скамья","Стойки"], "bench","maintain")
        self.assertEqual(x["goal"],"maintain")
        self.assertEqual(sum(any(i["source_id"]=="Barbell_Bench_Press_-_Medium_Grip" for i in d["exercises"]) for d in x["days"]),2)

    def test_bench_without_rack_explains_block(self):
        with self.assertRaisesRegex(IntentError, "Стойки"):
            self.build(profile(), ["Штанга","Скамья"], "bench")

    def test_sbd_anchors_exist(self):
        x = self.build(profile(), ["Штанга","Скамья","Стойки"], "powerlifting")
        sources = {i["source_id"] for d in x["days"] for i in d["exercises"] if i["priority"]}
        self.assertEqual(sources,{"Barbell_Bench_Press_-_Medium_Grip","Barbell_Squat","Barbell_Deadlift"})

    def test_first_pullup_requires_and_uses_matching_aid(self):
        with self.assertRaisesRegex(IntentError, "Резина"):
            self.build(profile(), ["Турник"], "first_pullup")
        x = self.build(profile(), ["Турник","Резина"], "first_pullup")
        self.assertEqual(sum(any(i["source_id"]=="Band_Assisted_Pull-Up" for i in d["exercises"]) for d in x["days"]),2)

    def test_dips_and_existing_pullup(self):
        for pr, eq, sid in [("dips","Брусья","Parallel_Bar_Dip"),("pullups","Турник","Pullups")]:
            x=build_preview(profile(),self.rows,goal="gain_muscle",priority=pr,equipment={eq},
                benchmarks={pr:{"reps":8,"mode":"bodyweight"}})
            self.assertTrue(any(i["source_id"]==sid and i["priority"] for d in x["days"] for i in d["exercises"]))

    def test_time_and_unsupported_schedule(self):
        x = self.build(profile(days=2,minutes=20), ["Гиря"])
        self.assertTrue(all(d["estimated_minutes"]<=20 for d in x["days"]))
        with self.assertRaises(IntentError):
            self.build(profile(days=7), [])

    def test_known_injury_blocks_self_service_preview(self):
        with self.assertRaises(IntentError):
            self.build(profile(injury="shoulders"), ["Штанга","Скамья","Стойки"], "bench")

    def test_zero_pushup_without_equipment_has_wall_regression(self):
        x = build_preview(profile(days=2,minutes=20), self.rows, goal="lose_fat", priority="pushups",
            equipment=set(), benchmarks={"pushups":{"reps":0,"mode":"bodyweight"}})
        self.assertEqual(x["days"][0]["exercises"][0]["source_id"], "NEXTLY_Wall_Pushup")
        self.assertTrue(all(i["source_id"] != "Pushups" for day in x["days"] for i in day["exercises"]))

    def test_exact_gear_rejects_catalog_mislabels(self):
        for gear, banned in [({"Гиря","Гири"},("гантел","двух гирь","двумя гирями","турецкий")),
                             ({"Гантели","Гантель"},("скамь","штанг","тренаж","блок")),
                             ({"Штанга","Стойки","Скамья"},("ez-гриф","т-гриф","руль"))]:
            x = self.build(profile(level="intermediate",days=3), gear)
            for d in x["days"]:
                for i in d["exercises"]:
                    self.assertFalse(any(v in i["name"].lower() for v in banned), i["name"])
                    if "Скамья" not in gear:
                        self.assertNotIn(i["source_id"], {"Dumbbell_Bench_Press","Dumbbell_Bench_Press_with_Neutral_Grip"})

    def test_powerlifting_specific_microcycle_not_generic_bodybuilding(self):
        allowed={"Barbell_Squat","Barbell_Bench_Press_-_Medium_Grip","Barbell_Deadlift",
                 "Bent_Over_Barbell_Row","Plank","Crunches","Dead_Bug","Lying_Leg_Curls",
                 "Seated_Leg_Curl","Stiff-Legged_Barbell_Deadlift","Standing_Dumbbell_Press",
                 "Close-Grip_Barbell_Bench_Press"}
        for count in (2,3,4):
            x=build_preview(profile(level="advanced",days=count,minutes=60),self.rows,goal="maintain",priority="powerlifting",
                equipment={"Штанга","Скамья","Стойки"},barbell_step_kg=2.5,
                benchmarks={"bench":{"weight_kg":110,"reps":6},"squat":{"weight_kg":140,"reps":5},"deadlift":{"weight_kg":170,"reps":5}})
            self.assertEqual(len(x["days"]),count)
            freq={sid:0 for sid in ["Barbell_Squat","Barbell_Bench_Press_-_Medium_Grip","Barbell_Deadlift"]}
            for d in x["days"]:
                self.assertIn(d["exercises"][0]["source_id"],freq)
                self.assertLessEqual(d["estimated_minutes"],60)
                for e in d["exercises"]:
                    self.assertIn(e["source_id"],allowed,e["name"])
                    self.assertIn("role",e)
                    if e["source_id"] in freq:
                        freq[e["source_id"]]+=1
                        self.assertGreaterEqual(e["rest_seconds"],180)
            self.assertGreaterEqual(freq["Barbell_Squat"],2 if count>=3 else 1)
            self.assertGreaterEqual(freq["Barbell_Bench_Press_-_Medium_Grip"],2)
            self.assertGreaterEqual(freq["Barbell_Deadlift"],1)
            self.assertTrue(any(e["emphasis"]=="light" for d in x["days"] for e in d["exercises"] if e["priority"]))

    def test_unknown_beginner_pushup_is_calibrated_with_easy_variant(self):
        plan=self.build(profile(days=2), [], goal="lose_fat")
        for day in plan["days"]:
            ids={e["source_id"] for e in day["exercises"]}
            self.assertIn("NEXTLY_Wall_Pushup",ids)
            self.assertNotIn("Pushups",ids)
            self.assertTrue(ids & {"Butt_Lift_Bridge","Glute_Kickback","Single_Leg_Glute_Bridge"})
            for item in day["exercises"]:
                if item["source_id"]=="Plank":
                    self.assertEqual(item["unit"],"seconds")
                self.assertLessEqual(item["sets"],2)
                self.assertTrue(item.get("notes"))

    def test_dumbbell_beginner_is_repeatable_and_not_oversupplied(self):
        plan=self.build(profile(days=3), ["Гантели","Гантель"])
        for day in plan["days"]:
            ids={e["source_id"] for e in day["exercises"]}
            self.assertIn("Dumbbell_Squat",ids)
            self.assertIn("Dumbbell_Floor_Press",ids)
            self.assertIn("Bent_Over_Two-Dumbbell_Row",ids)
            self.assertIn("Stiff-Legged_Dumbbell_Deadlift",ids)
            self.assertLessEqual(sum(e["sets"] for e in day["exercises"]),10)

    def test_machine_lower_has_no_duplicate_curl_and_uses_leg_press_first(self):
        plan=self.build(profile(level="intermediate",days=4),["Тренажёр","Блок"],goal="recompose")
        for day in plan["days"][1::2]:
            self.assertEqual(day["exercises"][0]["source_id"],"Leg_Press")
            ids={e["source_id"] for e in day["exercises"]}
            self.assertLessEqual(len(ids & {"Lying_Leg_Curls","Seated_Leg_Curl","Standing_Leg_Curl"}),1)
            self.assertTrue(ids & {"Single_Leg_Glute_Bridge","Cable_Deadlifts","Leverage_Deadlift"})

    def test_kettlebell_maintenance_has_hip_extension_and_keeps_load(self):
        plan=self.build(profile(level="intermediate",days=2,minutes=30),["Гиря","Гири"],goal="maintain")
        for day in plan["days"]:
            ids={e["source_id"] for e in day["exercises"]}
            self.assertIn("Goblet_Squat",ids)
            self.assertIn("One-Arm_Kettlebell_Row",ids)
            self.assertTrue(ids & {"NEXTLY_Kettlebell_Deadlift","Kettlebell_One-Legged_Deadlift","Single_Leg_Glute_Bridge"})

    def test_powerlifting_work_and_volume_use_different_reasoned_loads(self):
        x=build_preview(profile(level="advanced",days=4,minutes=60),self.rows,goal="maintain",priority="powerlifting",
                equipment={"Штанга","Скамья","Стойки"},barbell_step_kg=2.5,
                benchmarks={"bench":{"weight_kg":110,"reps":6},"squat":{"weight_kg":140,"reps":5},"deadlift":{"weight_kg":170,"reps":5}})
        bench=[e for d in x["days"] for e in d["exercises"] if e["source_id"]=="Barbell_Bench_Press_-_Medium_Grip" and e["priority"]]
        self.assertEqual(len(bench),2)
        self.assertGreaterEqual(bench[0]["planned_weights"][0],102.5)
        self.assertGreaterEqual(bench[1]["planned_weights"][0],85)
        self.assertLess(bench[1]["planned_weights"][0],bench[0]["planned_weights"][0])

    def test_first_pullup_has_two_reasonable_practice_days(self):
        x=self.build(profile(days=2,minutes=30),["Турник","Резина"],"first_pullup")
        practice=[e for d in x["days"] for e in d["exercises"] if e["source_id"]=="Band_Assisted_Pull-Up"]
        self.assertGreaterEqual(sum(e["sets"] for e in practice),4)
        self.assertTrue(all("резин" in e.get("notes","").lower() for e in practice))

    def test_streetlifting_does_not_stack_generic_pushup_variations(self):
        plan=build_preview(profile(level="advanced",days=3,minutes=45),self.rows,goal="gain_muscle",priority="streetlifting",
            equipment={"Турник","Брусья"},benchmarks={"pullups":{"weight_kg":15,"reps":10,"mode":"weighted"},"dips":{"weight_kg":20,"reps":12,"mode":"weighted"}})
        for day in plan["days"]:
            self.assertLessEqual(sum("отжиман" in e["name"].lower() and not e["priority"] for e in day["exercises"]),1)
        self.assertTrue(any(e.get("notes") and e["priority"] for d in plan["days"] for e in d["exercises"]))

    def test_weighted_streetlifting_repeats_confirmed_load_without_guessing_plates(self):
        plan=build_preview(profile(level="advanced",days=3,minutes=45),self.rows,goal="gain_muscle",priority="streetlifting",
            equipment={"Турник","Брусья"},benchmarks={"pullups":{"weight_kg":15,"reps":10,"mode":"weighted"},"dips":{"weight_kg":20,"reps":12,"mode":"weighted"}})
        for sid,weight in (("Pullups",15),("Parallel_Bar_Dip",20)):
            work=[e for d in plan["days"] for e in d["exercises"] if e["source_id"]==sid and e["priority"]]
            self.assertEqual(len(work),2)
            self.assertTrue(all(e["planned_weights"]==[weight]*e["sets"] for e in work))
            self.assertTrue(all(e["load_step_kg"] is None for e in work))

    def test_zero_bodyweight_target_is_not_lost_when_start_movement_is_easier(self):
        plan=build_preview(profile(days=2),self.rows,goal="maintain",priority="pushups",equipment=set(),
            benchmarks={"pushups":{"reps":0,"mode":"bodyweight"}},target_reps=10)
        self.assertEqual(plan["days"][0]["exercises"][0]["source_id"],"NEXTLY_Wall_Pushup")
        self.assertEqual(self.by_id[plan["strength_target"]["exercise_id"]].source_id,"Pushups")
        self.assertEqual(plan["strength_target"]["reps"],10)

    def test_zero_dip_is_preparatory_work_and_target_stays_dips(self):
        plan=build_preview(profile(days=2),self.rows,goal="maintain",priority="dips",equipment={"Брусья"},
            benchmarks={"dips":{"reps":0,"mode":"bodyweight"}},target_reps=5)
        self.assertEqual(plan["days"][0]["exercises"][0]["source_id"],"NEXTLY_Wall_Pushup")
        self.assertEqual(self.by_id[plan["strength_target"]["exercise_id"]].source_id,"Parallel_Bar_Dip")
        self.assertIn("подготовка",plan["days"][0]["exercises"][0]["notes"].lower())

    def test_existing_two_leg_bridge_and_kettlebell_deadlift_catalog_are_usable(self):
        for sid,gear in [("Butt_Lift_Bridge",{"Собственный вес","Коврик"}),("NEXTLY_Kettlebell_Deadlift",{"Гиря"})]:
            ex=next((x for x in self.rows if getattr(x,"source_id",None)==sid),None)
            self.assertIsNotNone(ex,sid)
            self.assertLessEqual(set(ex.equipment),gear)
            self.assertEqual(ex.category,"strength")
        plan=self.build(profile(level="intermediate",days=2,minutes=30),["Гиря","Гири"],goal="maintain")
        self.assertTrue(all("NEXTLY_Kettlebell_Deadlift" in {e["source_id"] for e in d["exercises"]} for d in plan["days"]))

    def test_heavy_barbell_work_allots_specific_warmup_time(self):
        plan=build_preview(profile(level="advanced",days=4,minutes=60),self.rows,goal="maintain",priority="powerlifting",
            equipment={"Штанга","Скамья","Стойки"},barbell_step_kg=2.5,
            benchmarks={"bench":{"weight_kg":110,"reps":6},"squat":{"weight_kg":140,"reps":5},"deadlift":{"weight_kg":170,"reps":5}})
        self.assertGreaterEqual(plan["days"][0]["estimated_minutes"],26)
