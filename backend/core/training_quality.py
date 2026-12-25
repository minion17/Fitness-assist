"""Independent gate for generated adaptive plans.

Hard errors are invalid/inconsistent prescriptions, not a medical efficacy score.
Limitations are disclosed instead of inventing equipment, ability or coverage.
Set totals are explicit movement-role totals per rotation, not per-muscle volume.
"""
from collections import Counter
from datetime import date, timedelta
from math import ceil, isfinite
import re
from types import SimpleNamespace as Obj

from backend.core.adaptive_roles import ROLE_OPTIONS, GENERAL_OPTIONS, FOCUS_ROLES, ANCHOR_ROLES, AXIAL_ACCESSORIES
from backend.core.programs import estimate_day_minutes

BARBELL = {"Barbell_Bench_Press_-_Medium_Grip","Barbell_Squat","Barbell_Deadlift"}
BENCHMARK = {"Barbell_Bench_Press_-_Medium_Grip":"bench","Barbell_Squat":"squat",
             "Barbell_Deadlift":"deadlift","Pullups":"pullups","Parallel_Bar_Dip":"dips"}
ROLE_BY_SOURCE = {sid:role for role,choices in GENERAL_OPTIONS.items() for sid in choices}
ROLE_BY_SOURCE.update(ANCHOR_ROLES)
# Glute bridge covers hip extension rather than replacing an unrelated exercise.
for sid in ("Butt_Lift_Bridge","Single_Leg_Glute_Bridge","Glute_Kickback","Hip_Lift_with_Band","Barbell_Glute_Bridge"):
    ROLE_BY_SOURCE[sid]="hip"
ROLE_BY_SOURCE["Close-Grip_Barbell_Bench_Press"]="press"
ROLE_BY_SOURCE["Incline_Push-Up"]="press"

def movement_family(sid):
    role=ROLE_BY_SOURCE.get(sid)
    if role=="hip":
        return "hip_extension" if sid in {"Butt_Lift_Bridge","Single_Leg_Glute_Bridge","Glute_Kickback","Hip_Lift_with_Band","Barbell_Glute_Bridge"} else "hip_hinge"
    return role


def intentional_pair(priority,first,second,anchors):
    return priority in {"powerlifting","bench"} and {first,second}=={
        "Barbell_Bench_Press_-_Medium_Grip","Close-Grip_Barbell_Bench_Press"} and (first in anchors or second in anchors)


def repair_optional_duplicates(plan,anchors):
    """Repair only a redundant optional slot. Never erase a required target
    to force a passing plan. A separate audit still checks the repaired output.
    """
    repairs=0
    for day in plan["days"]:
        kept=[]; families={}
        for item in day["exercises"]:
            sid=item["source_id"]; family=movement_family(sid)
            previous=families.get(family) if family else None
            if previous and not intentional_pair(plan.get("priority"),previous["source_id"],sid,anchors):
                if not item.get("priority"):
                    repairs+=1;continue
                if not previous.get("priority"):
                    kept.remove(previous);repairs+=1
            kept.append(item)
            if family:families[family]=item
        day["exercises"]=kept
        if repairs:
            day["estimated_minutes"]=adaptive_minutes(kept)
    return repairs


def adaptive_minutes(items):
    base=estimate_day_minutes(Obj(items=[Obj(**item) for item in items]))
    extra=0
    for item in items:
        if item.get("source_id") in BARBELL:
            extra+=6*60  # budget for progressive warmups, not an instruction to rush them
    return base+ceil(extra/60)


def calibration_mode(item, exercise):
    sid=item.get("source_id")
    if sid=="Band_Assisted_Pull-Up":
        return "assistance"
    if sid in {"NEXTLY_Wall_Pushup","Incline_Push-Up"}:
        return "bodyweight_skill"
    if getattr(exercise,"is_bodyweight",False):
        return None
    if set(exercise.equipment or []) & {"Эспандер","Резина"}:
        return "band_setup"
    if item.get("unit","reps")=="seconds":
        return None
    weights=item.get("planned_weights")
    if not weights or not all(isinstance(w,(float,int)) and w>0 for w in weights):
        return "external_load"
    return None

CALIBRATION_NOTES={
    "external_load":"Калибровка: не вычисляем вес из цели. Начни с лёгкого доступного веса; подбери рабочий подход с 2–3 повторами в запасе, запиши вес и усилие.",
    "assistance":"Калибровка: запиши резинку и положение опоры; сравнивай только одинаковые условия.",
    "bodyweight_skill":"Калибровка: записывай расстояние до стены или высоту опоры; сравнивай одинаковые условия.",
    "band_setup":"Калибровка: выбери посильную резинку, фиксируй её и положение."
}

def annotate_calibration(plan,catalog):
    count=set()
    for day in plan["days"]:
        for item in day["exercises"]:
            e=catalog.get(item["exercise_id"])
            if e is None:
                continue
            mode=calibration_mode(item,e)
            if mode:
                count.add(item["exercise_id"])
                item["calibration"]=mode
                message=CALIBRATION_NOTES[mode]
                note=item.get("notes") or ""
                if "Калибровка:" not in note:
                    item["notes"]=(note+" "+message).strip()[:300]
    return len(count)


def audit_plan(plan,catalog,*,have,level,minutes,count,required_anchors=(),benchmarks=None,capabilities=None):
    """Report hard blockers and user-readable limitations, without changing input."""
    errors=[];limitations=[];roles=Counter();calibration=set();anchors=Counter()
    benchmarks=benchmarks or {}
    days=plan.get("days",[])
    def err(code,message,day=None):
        errors.append({"code":code,"message":message,**({"day":day} if day is not None else {})})
    def limitation(code,message):
        limitations.append({"code":code,"message":message})
    if len(days)!=count:
        err("day_count","Число тренировок не соответствует выбранному графику.")
    for index,day in enumerate(days,1):
        ids=set(); families={}; day_anchors=set();exercise_rows=day.get("exercises",[])
        valid=True;total=0
        if any(e.get("source_id")=="Barbell_Deadlift" and e.get("priority") for e in exercise_rows) and any(e.get("source_id") in AXIAL_ACCESSORIES for e in exercise_rows):
            err("fatigue_conflict","В день приоритетной становой не добавляем ещё одну тяжело нагружающую поясницу тягу.",index)
        if not exercise_rows:
            err("empty_day","В тренировке нет упражнений.",index)
        for item in exercise_rows:
            eid=item.get("exercise_id"); e=catalog.get(eid); sid=item.get("source_id")
            if eid in ids:err("duplicate_exercise","Одно упражнение повторено в одном занятии.",index)
            ids.add(eid)
            if e is None or sid!=getattr(e,"source_id",None) or getattr(e,"owner_user_id",None) is not None:
                err("catalog","Упражнение не подтверждено каталогом.",index);valid=False;continue
            if set(e.equipment or [])-have:
                err("equipment",f"Нет подтверждённого оборудования для «{e.name}».",index)
            role=ROLE_BY_SOURCE.get(sid)
            if role is None:
                err("unknown_role",f"Не определена роль «{e.name}».",index)
            else:
                # A deliberate close-grip accessory in a powerlifting bench day is
                # not an accidental substitute for the competition bench.
                family=movement_family(sid)
                if family in families:
                    previous=families[family]
                    if not intentional_pair(plan.get("priority"),previous,sid,required_anchors):
                        err("duplicate_role",f"Дублируется двигательная роль: «{e.name}».",index)
                families[family]=sid
            sets=item.get("sets"); reps=str(item.get("reps",""));unit=item.get("unit","reps");rest=item.get("rest_seconds")
            m=re.fullmatch(r"\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?(?:\s*сек)?\s*",reps)
            if (not isinstance(sets,int) or isinstance(sets,bool) or not 1<=sets<=6 or
                unit not in {"reps","seconds"} or not m or not 1<=int(m[1])<=int(m[2] or m[1]) or
                (unit=="reps" and ("сек" in reps or int(m[2] or m[1])>30)) or
                (unit=="seconds" and int(m[2] or m[1])>120) or
                not isinstance(rest,int) or not 45<=rest<=600):
                err("prescription","Некорректны подходы, повторы, время или отдых.",index);valid=False;continue
            if capabilities is not None and sid in {"Pushups","Pullups","Parallel_Bar_Dip"}:
                confirmed=capabilities.get(sid)
                if confirmed is None or confirmed<3 or int(m[2] or m[1])>max(1,confirmed-2):
                    err("unconfirmed_capacity",f"Нет подтверждения посильных повторений для «{e.name}».",index)
            total+=sets
            if role: roles[role]+=sets
            if item.get("priority"):
                day_anchors.add(sid)
                if sid in BARBELL and rest<120:
                    err("priority_rest","Для силового приоритета оставь достаточный отдых между рабочими подходами.",index)
            ws=item.get("planned_weights")
            if ws is not None:
                if not isinstance(ws,list) or len(ws)!=sets or any(w is not None and
                     (not isinstance(w,(int,float)) or isinstance(w,bool) or not isfinite(w) or not 0<=w<=500) for w in ws):
                    err("load_shape","Некорректный список рабочих весов.",index)
                else:
                    known=(benchmarks.get(BENCHMARK.get(sid),{}) or {}).get("weight_kg")
                    if any(w is not None and w>0 and (known is None or w>known) for w in ws):
                        err("unconfirmed_load",f"Вес «{e.name}» превышает подтверждённую нагрузку или не имеет исходного подхода.",index)
            if calibration_mode(item,e):
                calibration.add(eid)
        for sid in day_anchors:
            anchors[sid]+=1
        if total>(10 if level=="beginner" else 16):
            err("volume_cap","Слишком много стартовых рабочих подходов в одном занятии.",index)
        if valid and exercise_rows:
            estimate=adaptive_minutes(exercise_rows)
            if estimate!=day.get("estimated_minutes"):
                err("duration_mismatch","Длительность не совпадает с назначенными подходами и отдыхом.",index)
            if estimate>minutes:
                err("duration","Не помещается в доступное время с разминкой и отдыхом.",index)
    for sid in required_anchors:
        minimum=1 if plan.get("priority")=="powerlifting" and sid!="Barbell_Bench_Press_-_Medium_Grip" else 2
        if anchors[sid]<minimum:
            err("missing_priority","Целевое движение потеряно при сборке тренировок.")
    # Coverage over the rotation. Specialty plans may deliberately prioritize a lift;
    # general plans explicitly disclose missing movement families.
    if plan.get("priority")=="none":
        for role,keys,message in [
            ("knee",("knee",),"Не хватает движения для передней поверхности ног."),
            ("hip",("hip",),"Не хватает движения для задней цепи."),
            ("press",("press","vertical_press"),"Не хватает посильного жимового движения."),
            ("pull",("row","vertical_pull"),"Не хватает полноценной тяги для спины. Уточни доступ к резинке, турнику или тренажёру."),
        ]:
            if not any(roles[r] for r in keys):
                limitation("missing_"+role,message)
    if plan.get("priority") in {"dips","streetlifting"} and "NEXTLY_Wall_Pushup" in required_anchors:
        limitation("dips_prep_only","На брусьях пока нет подтверждённых чистых повторов. Отжимания от стены — только подготовка; это не прямые брусья и не гарантия результата. Для следующего этапа нужен посильный вариант под контролем техники.")
    if plan.get("priority") in {"bench","squat","deadlift","powerlifting"} and not (roles["row"] or roles["vertical_pull"]):
        limitation("missing_back_support","В доступном инвентаре нет подходящей вспомогательной тяги для спины без лишней нагрузки. Не заменяем её случайным упражнением.")
    status="blocked" if errors else "limited" if limitations else "calibration" if calibration else "ready_to_review"
    return {"status":status,"errors":errors,"limitations":limitations,
            "sets_per_rotation":dict(roles),"calibration_exercises":len(calibration)}


def focus_dose_limits(plan, baseline, focus):
    """Compare direct planned role sets with an otherwise identical no-focus plan.
    A role is not a complete physiological muscle-volume estimate.
    """
    def counts(p):
        totals=Counter()
        for day in p["days"]:
            for item in day["exercises"]:
                sid=item["source_id"]
                role="glutes" if sid in ROLE_OPTIONS["glutes"] else ROLE_BY_SOURCE.get(sid)
                if role:totals[role]+=item["sets"]
        return totals
    actual, original=counts(plan),counts(baseline)
    names={'arms':'руки','chest':'грудь','belly':'корпус','glutes':'ягодицы','legs':'ноги','back':'спина'}
    limitations=[]
    for f in dict.fromkeys(focus):
        roles=FOCUS_ROLES.get(f,())
        if not roles:continue
        present=[r for r in roles if actual[r]]
        before=sum(original[r] for r in roles)
        after=sum(actual[r] for r in roles)
        if len(present)<len(roles) or after<=before:
            limitations.append({'code':'focus_limit','message':f'Акцент «{names[f]}»: {after} прямых подходов выбранных ролей за круг против {before} без акцента. Дополнительная доза или все выбранные роли не помещаются; общая базовая работа сохраняется. Уточни инвентарь, время или число акцентов.'})
    return limitations

def calendar_limitations(plan,dates):
    """A warning when two adjacent scheduled days both load the same major region.
    We don't infer weekly volume from rotating calendar slots or force a schedule.
    """
    quality=plan.get("quality")
    if not quality or not plan.get("days") or not dates:
        return
    region=lambda d: {"lower" if ROLE_BY_SOURCE.get(e["source_id"]) in {"knee","hip","hamstrings","calves"} else "upper"
                     for e in d["exercises"] if ROLE_BY_SOURCE.get(e["source_id"]) not in {"core",None}}
    rotation=[plan["days"][i%len(plan["days"])] for i in range(len(dates))]
    for a,b,da,db in zip(rotation,rotation[1:],dates,dates[1:]):
        if (date.fromisoformat(db)-date.fromisoformat(da)).days==1 and region(a)&region(b):
            quality["limitations"].append({"code":"adjacent_sessions","message":"В графике соседние дни нагружают одну область. По возможности оставь день восстановления или проверь усилие перед вторым занятием."})
            quality["status"]="limited"
            break


def calendar_quality(plan,config,today,*,catalog=None):
    """Project the entire finite block in consecutive seven-day windows.

    The first window starts on the requested date, not necessarily Monday.
    Rest weeks have zero sessions; never invent sessions beyond the last slot.
    Forecast assumes each slot is completed on schedule; actual records differ.
    """
    from backend.core.training_schedule import upcoming_dates
    from backend.core.training_phases import apply_phase, phase_for
    days=plan["days"]
    if not days:
        return
    dates=upcoming_dates(config,today,len(days)*plan["cycle_weeks"])
    calendar_limitations(plan,[d.isoformat() for d in dates])
    volume=[]
    weeks=(dates[-1]-today).days//7+1
    for week in range(weeks):
        first=today+timedelta(days=7*week)
        last=first+timedelta(days=6)
        roles=Counter();sessions=0;total=0;rounds=set();phases=set()
        primary=Counter();secondary=Counter();unclassified=0
        for index,day in enumerate(dates):
            if first<=day<=last:
                sessions+=1
                template=days[index%len(days)]
                number=template.get("forecast_round",index//len(days)+1)
                phase=phase_for(plan.get("phase_plan",[]),number)
                rounds.add(number)
                label=template.get("forecast_phase_label") or (phase["label"] if phase else None)
                if label:
                    phases.add(label)
                for e in apply_phase(template["exercises"],phase):
                    total+=e["sets"]
                    role=ROLE_BY_SOURCE.get(e["source_id"])
                    if role:
                        roles[role]+=e["sets"]
                    if catalog is not None:
                        info=catalog.get(e["exercise_id"])
                        main=set(getattr(info,"primary_muscles",None) or [])
                        assisting=set(getattr(info,"secondary_muscles",None) or [])-main
                        if not main:
                            unclassified+=e["sets"]
                        for muscle in sorted(main):
                            primary[muscle]+=e["sets"]
                        for muscle in sorted(assisting):
                            secondary[muscle]+=e["sets"]
        volume.append({"from":first.isoformat(),"to":last.isoformat(),"sessions":sessions,
                       "sets_by_role":dict(roles),"total_working_sets":total,
                       "rounds":sorted(rounds),"phase_labels":sorted(phases),
                       **({"primary_sets":dict(primary),"secondary_sets":dict(secondary),
                           "unclassified_sets":unclassified} if catalog is not None else {})})
    plan["quality"]["calendar_volume"]=volume
