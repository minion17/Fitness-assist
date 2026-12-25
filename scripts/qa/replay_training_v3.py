"""Exercise phase/calendar invariants on synthetic advanced athletes."""
from itertools import product
from datetime import date
from pathlib import Path
import json
from backend.core.training_intent import build_preview, IntentError
from backend.core.training_phases import apply_phase, phase_for
from backend.core.training_quality import adaptive_minutes, calendar_quality
from test_training_intent import catalog, profile

ROWS=catalog()
GEAR={"Штанга","Стойки","Скамья","Гантели","Гантель","Блок","Тренажёр"}
B={"bench":{"weight_kg":100,"reps":6},"squat":{"weight_kg":135,"reps":6},"deadlift":{"weight_kg":155,"reps":5}}
results={"attempted":0,"generated":0,"blocked":0,"phase_sessions":0,"changed_rep_sessions":0,"calendar_windows":0,"idle_windows":0}
for priority,count,length,minutes,rhythm in product(("bench","squat","deadlift","powerlifting"),(2,3,4),(4,8,12),(45,60,90),("weekly","7_7")):
    results["attempted"]+=1
    try:
        plan=build_preview(profile("advanced",count,minutes),ROWS,goal="gain_muscle",priority=priority,equipment=GEAR,
                           cycle_weeks=length,barbell_step_kg=2.5,benchmarks=B)
    except IntentError:
        results["blocked"]+=1
        continue
    results["generated"]+=1
    for round_no in range(1,length+1):
        phase=phase_for(plan["phase_plan"],round_no);assert phase
        for day in plan["days"]:
            actual=apply_phase(day["exercises"],phase);assert len(actual)==len(day["exercises"])
            assert adaptive_minutes(actual)<=minutes
            results["phase_sessions"]+=1
            results["changed_rep_sessions"]+=any(a["reps"]!=b["reps"] for a,b in zip(actual,day["exercises"]))
            for a,b in zip(actual,day["exercises"]):
                assert a["exercise_id"]==b["exercise_id"] and 1<=a["sets"]<=b["sets"]
                assert not a.get("planned_weights") or a["planned_weights"]==b["planned_weights"][:a["sets"]]
                if a["reps"]!=b["reps"]:
                    assert b["reps"]=="4-6" and a["reps"]=="3-5" and phase["kind"]=="strength_practice"
    config={"kind":"weekly","weekdays":{2:[0,3],3:[0,2,4],4:[0,1,3,5]}[count]} if rhythm=="weekly" else {"kind":"7_7","anchor":"2026-12-21","sessions":count}
    calendar_quality(plan,config,date(2026,12,21),catalog={e.id:e for e in ROWS})
    windows=plan["quality"]["calendar_volume"]
    assert sum(w["sessions"] for w in windows)==count*length
    for w in windows:
        assert sum(w["sets_by_role"].values())<=w["total_working_sets"]
        if w["sessions"]==0: assert not w["primary_sets"] and not w["secondary_sets"] and w["total_working_sets"]==0
    results["calendar_windows"]+=len(windows)
    results["idle_windows"]+=sum(w["sessions"]==0 for w in windows)
print(json.dumps(results,ensure_ascii=False,indent=2))
