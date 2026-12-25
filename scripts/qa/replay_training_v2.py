"""Read-only synthetic audit of NEXTLY generated training prescriptions.
Run in repository: PYTHONPATH=.:tests python3 scripts/qa/replay_training_v2.py --output /tmp/training-v2-replay
No database, no network, no actual user records, no exercise efficacy claim.
"""
from collections import Counter, defaultdict
from datetime import datetime, date, timedelta, timezone
from itertools import product
from pathlib import Path
from types import SimpleNamespace
import json
from test_training_intent import catalog, profile
from backend.core.training_intent import build_preview, IntentError, MACHINE_SOURCES
from backend.core.training_quality import calendar_quality, ROLE_BY_SOURCE
from backend.core.training_schedule import upcoming_dates, cycle_progress
from backend.core.training_feedback import decide
from backend.core.training_block_review import build_block_review, review_item
import argparse
parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,default=Path('/tmp/training-v2-replay'));args=parser.parse_args();ROOT=args.output;ROOT.mkdir(parents=True,exist_ok=True)
ROWS=catalog()
GEAR={
"none":set(),
"dumbbells":{"Гантели","Гантель"},
"kettlebell":{"Гиря","Гири"},
"bodyweight_gear":{"Турник","Брусья","Резина","Платформа"},
"barbell":{"Штанга","Стойки","Скамья"},
"gym":{"Штанга","Стойки","Скамья","Гантели","Гантель","Турник","Брусья","Резина","Гиря","Гири","Платформа"},
}
GOALS=("gain_muscle","lose_fat","recompose","maintain")
LEVELS=("beginner","intermediate","advanced")
TIMES=(20,30,45,60,90)
def p(level,count,minutes,**overrides):
    a=profile(level,count,minutes)
    a.sex="male";a.birth_year=1994;a.weight_kg=85;a.height_cm=182
    a.pushups={"beginner":"lt10","intermediate":"10_20","advanced":"gt20"}[level]
    a.pullups={"beginner":"none","intermediate":"6_10","advanced":"gt10"}[level]
    a.squats={"beginner":"lt15","intermediate":"15_30","advanced":"gt30"}[level]
    a.sleep_hours=8;a.stress="low";a.activity="moderate"
    for k,v in overrides.items(): setattr(a,k,v)
    return a
def make(level,count,mins,gear,goal,priority="none",benchmarks=None,cycle=8,focus=(),**kwargs):
    a=p(level,count,mins,focus=list(focus),**kwargs)
    g=GEAR[gear]
    machines={"level":"many","types":list(MACHINE_SOURCES)} if gear=="gym" else {"level":"none","types":[]}
    return build_preview(a,ROWS,goal=goal,priority=priority,equipment=set(g),benchmarks=benchmarks or {},
        cycle_weeks=cycle,barbell_step_kg=2.5 if priority in ("bench","squat","deadlift","powerlifting") and "Штанга" in g else None,
        session_count=count,session_minutes=mins,machine_access=machines)
def sig_day(day):
    return tuple((e["source_id"],e["sets"],e["reps"],e["rest_seconds"],tuple(e.get("planned_weights") or []),e.get("unit","reps")) for e in day["exercises"])
def sig(plan):
    return tuple(sig_day(d) for d in plan["days"])
def record(plan):
    return dict(days=[{"name":d["name"],"estimate":d["estimated_minutes"],"exercises":[{"id":e["source_id"],"sets":e["sets"],"reps":e["reps"],"rest":e["rest_seconds"],"step":e.get("load_step_kg"),"weights":e.get("planned_weights"),"calibration":e.get("calibration"),"priority":e["priority"]} for e in d["exercises"]]} for d in plan["days"]],quality=plan["quality"],cycle_weeks=plan["cycle_weeks"])
stats=Counter();errors=Counter();by_gear=defaultdict(Counter);results={}
for level,count,mins,gear,goal in product(LEVELS,(2,3,4),TIMES,GEAR,GOALS):
    key=(level,count,mins,gear,goal)
    stats["attempted"]+=1;by_gear[gear]["attempted"]+=1
    try: r=make(*key)
    except IntentError as exc:
        stats["blocked"]+=1;by_gear[gear]["blocked"]+=1;errors[str(exc)]+=1;continue
    stats["generated"]+=1;by_gear[gear]["generated"]+=1
    results[key]=r
    if len(set(sig(r)))==1:stats["all_days_exactly_equal"]+=1;by_gear[gear]["all_days_exactly_equal"]+=1
    if len(set(sig(r)))<len(r["days"]):stats["at_least_one_duplicate_day"]+=1
    if r["quality"]["limitations"]:stats["has_limitations"]+=1
    if r["quality"]["calibration_exercises"]:stats["has_calibration"]+=1
    if any(d["estimated_minutes"]>mins for d in r["days"]):stats["exceeds_estimated_limit"]+=1
    if level=="advanced" and goal=="gain_muscle" and gear not in {"none"}:
        stats["experienced_gain_generated"]+=1
        role=r["quality"]["sets_per_rotation"]
        # These are role counts, not muscle-volume standards. Inventory diagnostics only.
        if not role.get("vertical_press"):stats["experienced_gain_no_vertical_press"]+=1
        if not role.get("calves"):stats["experienced_gain_no_calves"]+=1
        if not role.get("biceps") and not role.get("triceps"):stats["experienced_gain_no_direct_arm_roles"]+=1
# Compare outcomes with exact same capability (otherwise different questionnaire levels confound).
pairs=Counter()
for count,mins,gear in product((2,3,4),TIMES,GEAR):
    for level in LEVELS:
        combo=[results.get((level,count,mins,gear,g)) for g in GOALS[:3]]
        if all(combo):
            pairs["3_goals_comparable"]+=1
            if len({sig(r) for r in combo})==1:pairs["3_goals_identical"]+=1
    for goal in GOALS:
        try:
            a=make("intermediate",count,mins,gear,goal,pushups="gt20",pullups="gt10",squats="gt30")
            b=make("advanced",count,mins,gear,goal,pushups="gt20",pullups="gt10",squats="gt30")
        except IntentError:continue
        pairs["level_pairs_comparable"]+=1
        if sig(a)==sig(b):pairs["intermediate_advanced_identical"]+=1
# Three cycle lengths compared systematically, across valid inputs.
for k,r in results.items():
    pairs["cycle_lengths_compared"]+=1
    x=make(*k,cycle=4);y=make(*k,cycle=12)
    if sig(x)==sig(r)==sig(y):pairs["base_rotation_lengths_identical"]+=1
    pairs['complete_phase_plan_lengths_compared']+=1
    if x.get('phase_plan')==r.get('phase_plan')==y.get('phase_plan'):pairs['complete_phase_plan_lengths_identical']+=1
    from backend.core.training_phases import phase_for,apply_phase
    phase_signatures={tuple(tuple(i['sets'] for i in apply_phase(d['exercises'],phase_for(r['phase_plan'],n))) for d in r['days']) for n in range(1,r['cycle_weeks']+1)}
    if len(phase_signatures)>1:pairs['phase_dose_varies']+=1
# Specialty matrix: confirmed gear and baseline, one plausible baseline per priority.
special=[
("bench","barbell",{"bench":{"weight_kg":110,"reps":6}}),
("squat","barbell",{"squat":{"weight_kg":140,"reps":5}}),
("deadlift","barbell",{"deadlift":{"weight_kg":180,"reps":5}}),
("powerlifting","gym",{"bench":{"weight_kg":110,"reps":6},"squat":{"weight_kg":140,"reps":5},"deadlift":{"weight_kg":180,"reps":5}}),
("first_pullup","bodyweight_gear",{"pullups":{"reps":0,"mode":"bodyweight"}}),
("pullups","bodyweight_gear",{"pullups":{"reps":10,"weight_kg":15,"mode":"weighted"}}),
("pushups","none",{"pushups":{"reps":20,"mode":"bodyweight"}}),
("dips","bodyweight_gear",{"dips":{"reps":10,"weight_kg":20,"mode":"weighted"}}),
("streetlifting","bodyweight_gear",{"pullups":{"reps":10,"weight_kg":15,"mode":"weighted"},"dips":{"reps":10,"weight_kg":20,"mode":"weighted"}})
]
s_stats=Counter();s_errors=Counter();s_each=defaultdict(Counter)
for (kind,gear,bench),level,n,t in product(special,LEVELS,(2,3,4),TIMES):
    s_stats["attempted"]+=1;s_each[kind]["attempted"]+=1
    try:r=make(level,n,t,gear,"gain_muscle",kind,bench)
    except IntentError as e:s_stats["blocked"]+=1;s_each[kind]["blocked"]+=1;s_errors[(kind,str(e))]+=1;continue
    s_stats["generated"]+=1;s_each[kind]["generated"]+=1
    if r["quality"]["limitations"]:s_stats["limitations"]+=1
    if any(d["estimated_minutes"]>t for d in r["days"]):s_stats["estimate_exceeds_limit"]+=1
    if r["quality"]["calibration_exercises"]:s_stats["calibration"]+=1
    if any(e.get("planned_weights") and not e.get("load_step_kg") for d in r["days"] for e in d["exercises"]):s_stats["known_weights_without_step"]+=1
examples={
"advanced_fullbody":record(make("advanced",3,60,"barbell","gain_muscle")),
"advanced_gym_fullbody":record(make("advanced",3,90,"gym","gain_muscle")),
"advanced_powerlifting":record(make("advanced",4,90,"gym","gain_muscle","powerlifting",special[3][2],cycle=12)),
"streetlifting":record(make("advanced",3,60,"bodyweight_gear","gain_muscle","streetlifting",special[-1][2],cycle=12)),
"home_beginner":record(make("beginner",3,30,"none","lose_fat")),
"advanced_home_no_gear":record(make("advanced",3,60,"none","gain_muscle")),
}
# Controlled input sensitivity: no medical inference here, merely which recorded fields the algorithm uses.
baseline=make("advanced",3,60,"gym","gain_muscle")
sensitivity={}
for k,v in {"birth_year":1955,"sex":"female","weight_kg":140,"height_cm":160,"sleep_hours":4,"stress":"high","activity":"very_high","squats":"lt15"}.items():
    try:other=make("advanced",3,60,"gym","gain_muscle",**{k:v});sensitivity[k]=sig(baseline)==sig(other)
    except IntentError as e:sensitivity[k]=str(e)
# Demonstrate current rotation lengths and no completeness field.
today=date(2026,12,21)
schedules={"weekly":{"kind":"weekly","weekdays":[0,2,4]},
"2_2":{"kind":"2_2","anchor":today.isoformat()},
"7_7":{"kind":"7_7","anchor":today.isoformat(),"sessions":3}}
schedule_examples={}
for name,config in schedules.items():
    n=2 if name=="2_2" else 3
    ds=upcoming_dates(config,today,n*8)
    schedule_examples[name]={"8_rounds_sessions":n*8,"start":ds[0].isoformat(),"finish":ds[-1].isoformat(),"elapsed_days_inclusive":(ds[-1]-ds[0]).days+1}
now=datetime(2026,12,24,tzinfo=timezone.utc)
def event(days,reps=12,weight=20,effort="easy",count=3,weights=None):
    return {"at":now-timedelta(days=days),"sets":[{"number":i+1,"reps":reps,"duration":None,"weight":weights[i] if weights else weight,"effort":effort,"assistance":None} for i in range(count)]}
history=[event(1),event(8)]
feedback={}
for label,opts in [("dumbbell_no_step",{}),("small_barbell_step",{"load_step_kg":1}),("bodyweight",{"bodyweight_progression":True}),("long_gap",{"load_step_kg":1,"max_gap_days":7})]:
    h=[event(1,weight=0),event(5,weight=0)] if label=="bodyweight" else history
    feedback[label]=decide("8-12",3,h,now,max_gap_days=opts.pop("max_gap_days",10),**opts)
feedback["three_stalled"]=decide("8-12",3,[event(i,weight=20,reps=10,effort="ok") for i in (1,8,15)],now,max_gap_days=10)
feedback["repeated_hard_no_step"]=decide("8-12",3,[event(i,weight=20,reps=8,effort="hard") for i in (1,8)],now,max_gap_days=10)
feedback["unequal_working_weights"]=decide("8-12",3,[event(i,weights=[30,25,20]) for i in (1,8)],now,max_gap_days=10)
feedback["12_month_history_new_day_only"]=decide("8-12",3,[],now,max_gap_days=10,requires_external_load=True)
feedback["short_sleep_blocks"]=decide("8-12",3,history,now,max_gap_days=10,load_step_kg=1,suppress_increase=True)
# Explicit partial sessions no longer count as complete rotations.
rotation=cycle_progress([1,2,3],4,[(1+(i%3),now+timedelta(days=i),'partial') for i in range(12)],timezone.utc)[0]
# Review retains exercise IDs, rest and order; no log-based role replacement.
full=make("advanced",3,60,"barbell","gain_muscle")
program={"name":"Synthetic","cycle_weeks":8,"schedule":schedules["weekly"],"days":[],"allow_increase":True}
for di,d in enumerate(full["days"],1):
    program["days"].append({"id":di,"name":d["name"],"exercises":[{**e,"equipment":next(x.equipment for x in ROWS if x.id==e["exercise_id"]),"is_bodyweight":getattr(next(x for x in ROWS if x.id==e["exercise_id"]),"is_bodyweight",False)} for e in d["exercises"]]})
review=build_block_review(program,{},now,decide,completed=True,reached=False)
same_order=all([i["exercise_id"] for i in a["exercises"]]==[i["exercise_id"] for i in b["exercises"]] for a,b in zip(program["days"],review["draft"]["days"]))
out={
"general_stats":dict(stats),"broad_gear_stats":{k:dict(v) for k,v in by_gear.items()},"general_block_reasons":dict(errors),"paired_comparisons":dict(pairs),
"specialty_stats":dict(s_stats),"specialties":{k:dict(v) for k,v in s_each.items()},"specialty_block_reasons":[[k[0],k[1],v] for k,v in s_errors.items()],
"input_sensitivity_identical":sensitivity,"schedule_examples":schedule_examples,"feedback":feedback,"cycle_credit_any_set":rotation,"next_block_same_exercise_order":same_order,"examples":examples}
# An intentionally unrated historical session remains unknown; the new UI can
# record a specific final working set, which is tested separately below.
feedback["ui_easy_no_set_effort"]=decide("6-8",3,[event(i,reps=8,weight=80,effort=None) for i in (1,8)],now,max_gap_days=10,load_step_kg=2.5)
feedback["direct_api_easy_per_set"]=decide("6-8",3,[event(i,reps=8,weight=80,effort="easy") for i in (1,8)],now,max_gap_days=10,load_step_kg=2.5)
focus_checks={}
for focus in ([],["arms"],["legs"],["glutes"],["chest"],["back"],["belly"],["arms","legs","glutes","chest","back","belly"]):
    f=make("advanced",3,90,"gym","gain_muscle",focus=focus)
    focus_checks[",".join(focus) or "none"]={"roles":f["quality"]["sets_per_rotation"],"limitations":f["quality"]["limitations"],"same_as_no_focus":sig(f)==sig(make("advanced",3,90,"gym","gain_muscle")),"estimated":f["days"][0]["estimated_minutes"],"first_day":[i["source_id"] for i in f["days"][0]["exercises"]]}
out["focus_checks"]=focus_checks
# Fixed-input 12-week replay. This checks software response to artificial logs, not physiology.
dates=upcoming_dates({"kind":"weekly","weekdays":[0,2,4]},date(2026,12,21),36)
by_slot={0:[],1:[],2:[]};counts=Counter();targets=[]
for i,d in enumerate(dates):
    slot=i%3; dt=datetime.combine(d,datetime.min.time(),timezone.utc)
    reply=decide("8-12",3,by_slot[slot],dt,requires_external_load=True,max_gap_days=10)
    counts[reply["code"]]+=1
    targets.append({"session":i+1,"slot":slot,"date":d.isoformat(),"code":reply["code"],"target":reply["next_target"]})
    by_slot[slot].append(dict(at=dt,sets=[dict(number=j+1,reps=12,duration=None,weight=60,effort=None,assistance=None) for j in range(3)]))
out["accelerated_12_cycle_unrated_replay"]={"sessions":36,"artificial_observed_sets_per_session_for_one_exercise":3,"counts":dict(counts),"targets":targets,"explanation":"Unrated records are intentionally held; no automatic progression without evidence."}
rated=[event(i,reps=8,weight=80,effort=None) for i in (1,8)]
for row in rated: row['sets'][-1]['effort']='easy'
feedback['explicit_last_working_set_rating']=decide('6-8',3,rated,now,load_step_kg=2.5,max_gap_days=10)
stock=json.loads((Path.cwd()/"content/programs/programs.json").read_text())
out["catalog_static_templates"]={"count":len(stock),"levels":dict(Counter(p["level"] for p in stock)),"names":[p["name"] for p in stock]}
(ROOT/"audit_results.json").write_text(json.dumps(out,ensure_ascii=False,indent=2))
for k,v in out.items():
    if k!="examples": print(k,json.dumps(v,ensure_ascii=False))
