"""Ten synthetic product-acceptance profiles; no personal data or production DB."""
import pytest
from conftest import grant_pro, new_user_headers
from datetime import date,timedelta
CASES = [{'sex': 'male', 'birth_year': 1990, 'experience': 'beginner', 'schedule': {'kind': 'weekly', 'weekdays': [0, 3]}, 'benchmarks': {}, 'target': None, 'goal': 'lose_fat', 'equipment': [], 'minutes': 30, 'label': 'М, новичок, похудение дома', 'weight_kg': 112, 'height_cm': 185, 'priority': 'none', 'profile_equipment': []}, {'sex': 'female', 'birth_year': 2003, 'experience': 'beginner', 'schedule': {'kind': 'flexible', 'sessions': 3}, 'benchmarks': {}, 'target': None, 'goal': 'gain_muscle', 'equipment': ['Гантели', 'Гантель'], 'minutes': 45, 'label': 'Ж, новичок, набор дома, гантели', 'weight_kg': 52, 'height_cm': 160, 'priority': 'none', 'profile_equipment': ['dumbbells']}, {'sex': 'male', 'birth_year': 1987, 'experience': 'intermediate', 'schedule': {'kind': '2_2', 'anchor': '2026-12-22'}, 'benchmarks': {}, 'target': None, 'goal': 'maintain', 'equipment': ['Гиря', 'Гири'], 'minutes': 30, 'label': 'М, гиря, поддержание', 'weight_kg': 78, 'height_cm': 177, 'priority': 'none', 'profile_equipment': ['kettlebell']}, {'sex': 'female', 'birth_year': 1993, 'experience': 'intermediate', 'schedule': {'kind': 'weekly', 'weekdays': [0, 1, 3, 5]}, 'benchmarks': {}, 'target': None, 'goal': 'recompose', 'equipment': ['Тренажёр', 'Блок'], 'minutes': 45, 'label': 'Ж, тренажёры, рекомпозиция', 'weight_kg': 78, 'height_cm': 169, 'priority': 'none', 'profile_equipment': ['machine', 'cable_machine']}, {'sex': 'male', 'birth_year': 2002, 'experience': 'beginner', 'schedule': {'kind': '7_7', 'anchor': '2026-12-21', 'sessions': 3}, 'benchmarks': {'bench': {'weight_kg': 40, 'reps': 8}}, 'target': [100, 1], 'goal': 'gain_muscle', 'equipment': ['Штанга', 'Стойки', 'Скамья'], 'minutes': 45, 'label': 'М, новичок, жим 40×8 →100', 'weight_kg': 60, 'height_cm': 165, 'priority': 'bench', 'profile_equipment': ['barbell', 'bench']}, {'sex': 'female', 'birth_year': 1994, 'experience': 'advanced', 'schedule': {'kind': 'weekly', 'weekdays': [0, 2, 4]}, 'benchmarks': {'bench': {'weight_kg': 75, 'reps': 8}}, 'target': [100, 1], 'goal': 'maintain', 'equipment': ['Штанга', 'Стойки', 'Скамья'], 'minutes': 60, 'label': 'Ж, опытная, жим 75×8 →100', 'weight_kg': 75, 'height_cm': 173, 'priority': 'bench', 'profile_equipment': ['barbell', 'bench']}, {'sex': 'female', 'birth_year': 1999, 'experience': 'beginner', 'schedule': {'kind': 'flexible', 'sessions': 2}, 'benchmarks': {'pullups': {'reps': 0, 'mode': 'bodyweight'}}, 'target': None, 'goal': 'gain_muscle', 'equipment': ['Турник', 'Резина'], 'minutes': 30, 'label': 'Ж, первое подтягивание', 'weight_kg': 62, 'height_cm': 165, 'priority': 'first_pullup', 'profile_equipment': ['pullup_bar', 'band']}, {'sex': 'male', 'birth_year': 1992, 'experience': 'advanced', 'schedule': {'kind': 'weekly', 'weekdays': [0, 1, 3, 5]}, 'benchmarks': {'bench': {'weight_kg': 110, 'reps': 6}, 'squat': {'weight_kg': 140, 'reps': 5}, 'deadlift': {'weight_kg': 170, 'reps': 5}}, 'target': None, 'goal': 'maintain', 'equipment': ['Штанга', 'Стойки', 'Скамья'], 'minutes': 60, 'label': 'М, троеборье, опытный', 'weight_kg': 95, 'height_cm': 185, 'priority': 'powerlifting', 'profile_equipment': ['barbell', 'bench']}, {'sex': 'female', 'birth_year': 1996, 'experience': 'beginner', 'schedule': {'kind': 'flexible', 'sessions': 2}, 'benchmarks': {'pushups': {'reps': 0, 'mode': 'bodyweight'}}, 'target': None, 'goal': 'lose_fat', 'equipment': [], 'minutes': 20, 'label': 'Ж, отжимания с нуля', 'weight_kg': 85, 'height_cm': 171, 'priority': 'pushups', 'profile_equipment': []}, {'sex': 'male', 'birth_year': 1995, 'experience': 'advanced', 'schedule': {'kind': 'weekly', 'weekdays': [0, 2, 4]}, 'benchmarks': {'pullups': {'reps': 10, 'weight_kg': 15, 'mode': 'weighted'}, 'dips': {'reps': 12, 'weight_kg': 20, 'mode': 'weighted'}}, 'target': None, 'goal': 'gain_muscle', 'equipment': ['Турник', 'Брусья'], 'minutes': 45, 'label': 'М, стритлифтинг с отягощением', 'weight_kg': 82, 'height_cm': 180, 'priority': 'streetlifting', 'profile_equipment': ['pullup_bar']}]

@pytest.mark.parametrize("case", CASES, ids=[x["label"] for x in CASES])
def test_persona_preview_save_and_log(client, seeded, case):
    h = new_user_headers()
    grant_pro(client, h)
    def req(method,path,**kw):
        response=client.request(method,path,headers=h,**kw)
        assert response.status_code==200,(path,response.text)
        return response.json()
    schedule=dict(case["schedule"])
    if schedule["kind"] in ("2_2","7_7"):
        schedule["anchor"]=(date.today()-timedelta(days=1)).isoformat()
    days=len(schedule.get("weekdays",[])) or schedule.get("sessions",2)
    intent={"priority":case["priority"],"benchmarks":case["benchmarks"]}
    if case["target"]:
        intent.update(target_weight_kg=case["target"][0],target_reps=case["target"][1])
    req("PUT","/api/profile",json={**{k:case[k] for k in ("sex","birth_year","height_cm","weight_kg","experience")},
        "goal":{"lose_fat":"fat_loss","gain_muscle":"muscle_gain","recompose":"fat_loss","maintain":"maintenance"}[case["goal"]],
        "activity":"moderate","equipment":case["profile_equipment"],"sessions_per_week":days,
        "session_minutes":case["minutes"],"training_intake":intent})
    body={**intent,"goal":case["goal"],"equipment":case["equipment"],"cycle_weeks":4,"schedule":schedule}
    if "Штанга" in case["equipment"]:
        body["barbell_step_kg"]=2.5
    p=req("POST","/api/programs/generate/preview",json=body)
    catalog={e["id"]:e for e in req("GET","/api/exercises")}
    assert len(p["days"])==days
    for day in p["days"]:
        assert 0<day["estimated_minutes"]<=case["minutes"]
        for e in day["exercises"]:
            assert e.get("notes"), (case["label"],e["name"])
            if e["source_id"]=="Plank":
                assert e.get("unit")=="seconds"
            assert set(catalog[e["exercise_id"]]["equipment"])<=set(case["equipment"])|{"Коврик","Собственный вес"}
    if case["experience"]=="beginner":
        assert all(sum(e["sets"] for e in day["exercises"])<=10 for day in p["days"])
    if case["priority"]=="none" and case["goal"]=="lose_fat":
        assert all("NEXTLY_Wall_Pushup" in {e["source_id"] for e in day["exercises"]} for day in p["days"])
    if case["priority"]=="first_pullup":
        assert sum(e["sets"] for day in p["days"] for e in day["exercises"] if e["source_id"]=="Band_Assisted_Pull-Up")>=4
    save=req("POST","/api/programs",json={"name":case["label"],"adaptive":True,"cycle_weeks":4,
        "strength_target":p["strength_target"],"training_intake":intent,"schedule":p["schedule"],
        "days":[{"name":d["name"],"exercises":d["exercises"]} for d in p["days"]]})
    req("PUT","/api/settings",json={"program_id":save["id"]})
    selected=next(row for row in req("GET","/api/programs") if row["id"]==save["id"])
    assert selected["cycle"]["next_day_id"]==selected["days"][0]["id"]
    assert [d["estimated_minutes"] for d in selected["days"]]==[d["estimated_minutes"] for d in p["days"]]
    if case["priority"]=="powerlifting":
        assert all(e["notes"] for day in selected["days"] for e in day["exercises"])
        assert selected["days"][0]["exercises"][0]["source_id"]=="Barbell_Squat"
    if case["priority"]=="pushups":
        assert p["days"][0]["exercises"][0]["source_id"]=="NEXTLY_Wall_Pushup"
    if case["priority"]=="streetlifting":
        item=selected["days"][0]["exercises"][0]
        assert item["source_id"]=="Pullups" and item["planned_weights"][0]==15
        log=req("POST","/api/workout-logs",json={"program_day_id":selected["days"][0]["id"]})["id"]
        req("POST",f"/api/workout-logs/{log}/sets",json={"exercise_id":item["exercise_id"],"set_number":1,"reps":5,"weight_kg":15})
        req("POST",f"/api/workout-logs/{log}/complete")
        assert req("GET",f"/api/workout-logs/{log}")["sets"][0]["weight_kg"]==15
