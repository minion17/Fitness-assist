"""Role-based adaptive training policy, not interchangeable muscle slots.

Evidence and limits are recorded in docs/adaptive-training-evidence.md.
The catalog is an inventory of movements, not a prescription database.
"""
from math import floor

# Ordered choices for a role; exact availability is enforced by the caller.
# Prefer simple loadable movements to unloaded alternatives, repeat deliberately.
ROLE_OPTIONS = {
    "knee": ("Leg_Press", "Barbell_Squat", "Dumbbell_Squat", "Goblet_Squat", "Squats_-_With_Bands", "Bodyweight_Squat"),
    "hip": ("Stiff-Legged_Dumbbell_Deadlift", "Stiff-Legged_Barbell_Deadlift", "NEXTLY_Kettlebell_Deadlift", "Kettlebell_One-Legged_Deadlift", "Cable_Deadlifts", "Leverage_Deadlift", "Band_Good_Morning", "Butt_Lift_Bridge", "Single_Leg_Glute_Bridge", "Glute_Kickback"),
    "press": ("Leverage_Chest_Press", "Cable_Chest_Press", "Barbell_Bench_Press_-_Medium_Grip", "Dumbbell_Floor_Press", "One-Arm_Kettlebell_Floor_Press", "Pushups", "NEXTLY_Wall_Pushup"),
    "row": ("Seated_Cable_Rows", "Leverage_Iso_Row", "Bent_Over_Two-Dumbbell_Row", "One-Arm_Dumbbell_Row", "One-Arm_Kettlebell_Row", "Bent_Over_Barbell_Row"),
    "vertical_pull": ("Close-Grip_Front_Lat_Pulldown", "Wide-Grip_Lat_Pulldown", "Band_Assisted_Pull-Up", "Pullups"),
    "vertical_press": ("Leverage_Shoulder_Press", "Cable_Shoulder_Press", "Standing_Dumbbell_Press", "Barbell_Shoulder_Press", "Shoulder_Press_-_With_Bands"),
    "hamstrings": ("Seated_Leg_Curl", "Lying_Leg_Curls", "Standing_Leg_Curl"),
    "glutes": ("Barbell_Glute_Bridge", "Hip_Lift_with_Band", "Butt_Lift_Bridge", "Single_Leg_Glute_Bridge", "Glute_Kickback"),
    "core": ("Dead_Bug", "Plank", "Crunches"),
    "biceps": ("Dumbbell_Bicep_Curl", "Machine_Bicep_Curl"),
    "triceps": ("Triceps_Pushdown", "Cable_One_Arm_Tricep_Extension", "Lying_Dumbbell_Tricep_Extension", "Lying_Triceps_Press", "Kettlebell_Overhead_Triceps_Extension"),
    "calves": ("Seated_Calf_Raise", "Dumbbell_Seated_One-Leg_Calf_Raise", "Standing_Barbell_Calf_Raise"),
}
# Reviewed general-plan additions; keep specialist assistance unchanged.
GENERAL_ADDITIONS = {
    "knee": ("Split_Squat_with_Dumbbells", "Bodyweight_Walking_Lunge"),
    "press": ("Alternating_Floor_Press",),
    "row": ("Bent_Over_Two-Dumbbell_Row_With_Palms_In", "Two-Arm_Kettlebell_Row"),
    "vertical_press": ("Kettlebell_Seated_Press",),
    "biceps": ("Barbell_Curl", "Hammer_Curls"),
    "triceps": ("Band_Skull_Crusher",),
    "calves": ("Calf_Raises_-_With_Bands", "Barbell_Seated_Calf_Raise"),
}
# These are movement assignments, not random equipment substitutions.
GENERAL_OPTIONS = {role: opts + GENERAL_ADDITIONS.get(role, ()) for role, opts in ROLE_OPTIONS.items()}

ROLE_TEXT = {
    "knee": "Основная работа ног с разгибанием колена",
    "hip": "Задняя цепь и разгибание бедра",
    "press": "Горизонтальный жим: грудь и трицепс",
    "row": "Тяга: горизонтальная работа спины",
    "vertical_pull": "Вертикальная тяга: спина и сгибатели локтя",
    "vertical_press": "Жим вверх: плечи и трицепс",
    "hamstrings": "Сгибание колена: задняя поверхность бедра",
    "glutes": "Дополнительная работа ягодичных",
    "core": "Контроль корпуса",
    "biceps": "Акцент на сгибатели локтя",
    "triceps": "Акцент на разгибатели локтя",
    "calves": "Дополнительная работа голени",
}
FOCUS_ROLES = {
    "arms": ("biceps","triceps"), "chest": ("press",), "belly": ("core",),
    "glutes": ("glutes",), "legs": ("hamstrings","calves"), "back": ("row","vertical_pull"),
}
ANCHOR_ROLES = {
    "Barbell_Bench_Press_-_Medium_Grip": "press", "Barbell_Squat": "knee",
    "Barbell_Deadlift": "hip", "Pullups": "vertical_pull", "Band_Assisted_Pull-Up": "vertical_pull",
    "Parallel_Bar_Dip": "press", "Pushups": "press", "NEXTLY_Wall_Pushup": "press", "Incline_Push-Up":"press",
}
# Specific safely calibratable intermediate movements; not a blanket override of difficulty.
CALIBRATABLE = {"Barbell_Squat","Barbell_Bench_Press_-_Medium_Grip","Dumbbell_Floor_Press",
                "One-Arm_Kettlebell_Floor_Press","One-Arm_Kettlebell_Row","Bent_Over_Barbell_Row",
                "Stiff-Legged_Barbell_Deadlift"}

def level_for(profile):
    return getattr(profile,"experience",None) or "beginner"

def start_barbell_weight(benchmark, step, emphasis, level):
    """Epley estimate used only as a conservative starting guess, never a forecast.

    The reported set may not be a true rep max. Cap at known working weight,
    round down to available plates, and require effort calibration in the gym.
    """
    kg, reps = benchmark.get("weight_kg"), benchmark.get("reps")
    if not kg or not reps or not 1 <= reps <= 10 or not step:
        return None
    estimate = kg * (1 + reps / 30) if reps > 1 else kg
    pct = {"work": .70 if level=="beginner" else .80,
           "light": .60 if level=="beginner" else .62,
           "volume": .65 if level=="beginner" else .70}[emphasis]
    known_cap = kg-step if kg > step else kg
    weight = floor((min(known_cap, estimate*pct) + 1e-8) / step) * step
    return round(weight,2) if weight>0 else None

# Equipment-specific alternatives. They share the same movement role.
SUPPORTED_ROWS = ("Seated_Cable_Rows", "Leverage_Iso_Row", "One-Arm_Dumbbell_Row")
LOW_FATIGUE_HIP = ("Butt_Lift_Bridge", "Hip_Lift_with_Band", "Single_Leg_Glute_Bridge")
LOW_FATIGUE_KNEE = ("Leg_Press", "Dumbbell_Squat", "Goblet_Squat", "Squats_-_With_Bands", "Bodyweight_Squat")
AXIAL_ACCESSORIES = {"Bent_Over_Barbell_Row","Bent_Over_Two-Dumbbell_Row","Bent_Over_Two-Dumbbell_Row_With_Palms_In",
                     "Stiff-Legged_Barbell_Deadlift","Stiff-Legged_Dumbbell_Deadlift","NEXTLY_Kettlebell_Deadlift",
                     "Kettlebell_One-Legged_Deadlift","Band_Good_Morning"}
SPECIALTIES = {"bench","squat","deadlift"}
UPPER = ["press","row","vertical_pull","vertical_press","core"]
LOWER = ["knee","hip","hamstrings","core","calves"]

def specialty_slots(priority,count):
    """A small explicit weekly architecture, not identical full-body slots.

    Two days cover the main movement and whole-body support. Three add a
    complementary day; four separate upper and lower recovery. Role order
    determines what survives a real time limit.
    """
    if priority=="bench":
        work=("Жим · силовой", ["row","triceps","knee","hip","core"])
        volume=("Жим · объём", ["row","triceps","vertical_pull","hip","knee","core"])
        support=("Низ тела · поддержка", LOWER)
        if count==2:return [work,volume]
        if count==3:return [("Жим · силовой",["row","triceps","knee","core"]),support,("Жим · объём",["row","triceps","vertical_pull","hip","core"])]
        return [("Жим · силовой",["row","triceps","vertical_pull","core"]),
                support,("Жим · объём",["row","triceps","vertical_pull","core"]),
                ("Низ тела · поддержка B",["knee","hip","hamstrings","calves","core"])]
    if priority=="squat":
        work=("Присед · силовой",["hamstrings","hip","press","row","core"])
        volume=("Присед · объём",["hip","hamstrings","press","row","core"])
        if count==2:return [work,volume]
        if count==3:return [work,("Верх тела · поддержка",UPPER),volume]
        return [("Присед · силовой",["hamstrings","hip","core","calves"]),
                ("Верх тела · поддержка A",UPPER),
                ("Присед · объём",["hip","hamstrings","core","calves"]),
                ("Верх тела · поддержка B",["press","row","vertical_pull","core","triceps"])]
    work=("Становая · силовой",["knee","press","row","vertical_pull","core"])
    technique=("Становая · техника",["hip","knee","press","vertical_pull","row","core"])
    if count==2:return [work,technique]
    if count==3:return [work,("Верх тела · поддержка",UPPER),technique]
    return [("Становая · силовой",["knee","core","hamstrings"]),
            ("Верх тела · поддержка A",UPPER),
            ("Становая · техника",["hip","knee","hamstrings","core"]),
            ("Верх тела · поддержка B",["press","row","vertical_pull","core","triceps"])]

def bodyweight_capacity(profile,benchmarks=None):
    """A conservative observed lower bound. Experience is not proof of ability."""
    data=benchmarks or {}
    out={"Pushups":{"lt10":0,"10_20":10,"gt20":20}.get(getattr(profile,"pushups",None)),
         "Pullups":{"none":0,"1_5":1,"6_10":6,"gt10":10}.get(getattr(profile,"pullups",None)),
         "Parallel_Bar_Dip":None}
    for sid,key in (("Pushups","pushups"),("Pullups","pullups"),("Parallel_Bar_Dip","dips")):
        b=data.get(key) or {}
        if b.get("reps") is not None:
            out[sid]=0 if b.get("mode") in {"band","wall","incline"} else b["reps"]
    return out

def general_slots(level, goal, count, n, short):
    """Stable within a block: retain main patterns and allocate complementary slots.
    With scarce time or novice calibration, repeat a simpler movement base.
    """
    base=["knee","press","row","hip","vertical_pull","vertical_press","core"]
    if count==4:
        if n%2==0:
            return "Верх тела", (["press","row","vertical_pull","triceps","vertical_press","core","biceps"]
                if n==0 else ["row","press","vertical_press","biceps","vertical_pull","core","triceps"]) if level!="beginner" and not short else UPPER[:]
        return "Низ тела", (["knee","hip","calves","hamstrings","core","glutes"]
                if n==1 else ["knee","hip","hamstrings","core","calves","glutes"]) if level!="beginner" and not short else LOWER[:]
    if short:
        return "Всё тело", base if n%2==0 else ["hip","row","press","knee","vertical_pull","vertical_press","core"]
    if level=="beginner":
        return "Всё тело",base
    slots=(
        ["knee","press","row","hip","vertical_pull","triceps","calves","core","vertical_press","biceps"],
        ["hip","row","press","knee","vertical_press","biceps","core","vertical_pull","calves","triceps"],
        ["press","knee","row","hip","calves","core","vertical_pull","vertical_press","biceps","triceps"]
    )
    if goal in {"maintain","lose_fat"}:
        # No compulsory extra isolation work for a retention-oriented plan.
        return "Всё тело", [r for r in slots[n] if r not in {"biceps","triceps","calves"}]+["calves","biceps","triceps"]
    return "Всё тело",slots[n][:]


def basic_days(profile, goal, priority, count, source_map, anchors, *, session_minutes=None, benchmarks=None):
    level=level_for(profile)
    ability=bodyweight_capacity(profile,benchmarks)
    known_push=(ability["Pushups"] or 0)>=10
    known_pull=(ability["Pullups"] or 0)>=6
    # A novice with no known successful floor push-up is offered a loadable
    # press or wall press, not an arbitrary number of full push-ups.
    def permitted(sid,e):
        if sid=="Pushups" and not known_push:
            return False
        if sid=="Pullups" and not known_pull:
            return False
        return (e.difficulty=="beginner" or level!="beginner" and e.difficulty=="intermediate"
                or level=="beginner" and sid in CALIBRATABLE)
    general=priority=="none"
    short_general=general and (session_minutes if session_minutes is not None else getattr(profile,"session_minutes",None) or 45)<=30
    days=[]
    for n in range(count):
        anchor_ids=set(anchors[n])
        occupied={ANCHOR_ROLES[s] for s in anchor_ids if s in ANCHOR_ROLES}
        # Upper/lower for four general days if there's enough resistance;
        # strength-focus days remain whole-body support, not a random PPL overlay.
        if priority in SPECIALTIES:
            name,roles=specialty_slots(priority,count)[n]
            roles=list(roles)
        elif general:
            name,roles=general_slots(level,goal,count,n,short_general)
        elif priority=="streetlifting":
            name="Силовая"
            roles=["knee","hip","core","row"]
        else:
            name="Всё тело" if general else "Силовая"
            roles=["knee","press","row","hip","vertical_pull","vertical_press","core"]
            if short_general and n%2:
                roles=["hip","row","press","knee","vertical_pull","vertical_press","core"]
        if "vertical_pull" in occupied:
            # A floor push remains useful; a second similar vertical pull is not needed.
            roles=[r for r in roles if r!="vertical_pull"]
        if "press" in occupied:
            roles=[r for r in roles if r not in {"press","vertical_press"}]
        for focus in getattr(profile,"focus",None) or []:
            for role in FOCUS_ROLES.get(focus,()):
                if priority in SPECIALTIES:
                    upper=any(r in roles for r in ("press","row","triceps","vertical_pull","vertical_press"))
                    lower=any(r in roles for r in ("knee","hip","hamstrings","calves"))
                    if role not in roles and role not in occupied and (role=="core" or upper and role in {"biceps","triceps","vertical_pull","row"} or lower and role in {"glutes","hamstrings","calves"}):
                        roles.append(role) # optional secondary focus, after the primary roles
                    continue
                if role not in roles and (name!="Верх тела" or role not in {"glutes","hamstrings","calves"}) and (name!="Низ тела" or role in {"glutes","hamstrings","calves","core"}):
                    roles.insert(min(4,len(roles)),role)
        focus_roles={r for focus in getattr(profile,"focus",None) or [] for r in FOCUS_ROLES.get(focus,())}
        prepared_growth=general and level=="advanced" and goal=="gain_muscle" and (session_minutes or getattr(profile,"session_minutes",None) or 45)>=60
        # Give each selectable accent a fair early slot, while keeping both
        # horizontal and lower-body patterns across the rotation.
        if general and len(set(getattr(profile,"focus",None) or []))>2:
            # A request to prioritize most of the body is not a true specialization.
            # Preserve balanced baseline and disclose each non-increased focus.
            name,roles=general_slots(level,goal,count,n,short_general)
            focus_roles=set()
        elif general and focus_roles and not short_general:
            preferred=[r for r in roles if r in focus_roles]
            if preferred:
                offset=n%len(preferred)
                preferred=preferred[offset:]+preferred[:offset]
            other=[r for r in roles if r not in focus_roles]
            pivot=min(2,len(other))
            roles=other[:pivot]+preferred[:1]+other[pivot:4]+preferred[1:]+other[4:]
        items=[]; used=set()
        for role in roles:
            if role in occupied:
                continue
            opts=GENERAL_OPTIONS[role] if general else ROLE_OPTIONS[role]
            if priority=="deadlift":
                if role=="row":opts=SUPPORTED_ROWS if anchor_ids else SUPPORTED_ROWS+("Bent_Over_Barbell_Row",)
                if role=="hip":opts=LOW_FATIGUE_HIP
                if role=="knee":opts=LOW_FATIGUE_KNEE
            elif priority=="squat" and anchor_ids:
                if role=="hip":opts=LOW_FATIGUE_HIP
                if role=="row":opts=SUPPORTED_ROWS+tuple(s for s in opts if s not in SUPPORTED_ROWS)
            # Prepared general lifters receive a stable A/B microcycle, not
            # weekly random replacements. Prefer an alternative in the same
            # role/resistance type; the first exposure remains the familiar base.
            variation_index=n//2 if count==4 else n
            if general and level=="advanced" and not short_general and variation_index%2 and role in {"knee","hip","vertical_pull","vertical_press"}:
                possible=[sid for sid in opts if (e:=source_map.get(sid)) is not None and permitted(sid,e)]
                if possible:
                    first=source_map[possible[0]]
                    alternative=next((sid for sid in possible[1:] if source_map[sid].is_bodyweight==first.is_bodyweight),None)
                    if alternative: opts=(alternative,)+tuple(sid for sid in opts if sid!=alternative)
            for sid in opts:
                e=source_map.get(sid)
                if e is None or sid in used or sid in anchor_ids or not permitted(sid,e):
                    continue
                if short_general and sid in {"Barbell_Squat","Barbell_Bench_Press_-_Medium_Grip","Barbell_Deadlift"} and used&{"Barbell_Squat","Barbell_Bench_Press_-_Medium_Grip","Barbell_Deadlift"}:
                    continue  # two progressive barbell warmups crowd out a 20–30 minute general session
                # A row missing because of no equipment is a real limitation,
                # not an invitation to select a random isolation movement.
                reps="8-12"; unit="reps"
                sets=2 if level=="beginner" or goal=="maintain" or priority in SPECIALTIES or short_general else 3
                if role=="core" or role in {"biceps","triceps","calves","hamstrings","glutes"}:
                    sets=2
                if general and not short_general and level!="beginner":
                    main=role in {"knee","hip","press","row","vertical_pull","vertical_press"}
                    if goal=="gain_muscle" and main:
                        sets=3 if len(items)<(2 if prepared_growth else 1) else 2
                    if goal=="lose_fat":
                        # Preserve the major movements in a deficit; more sets are not a calorie prescription.
                        sets=2
                    elif goal=="recompose":
                        sets=3 if main and len(items)==0 and level=="advanced" else 2
                    if focus_roles:
                        if role in focus_roles and goal in {"gain_muscle","recompose"}:
                            sets=3 if level=="advanced" else max(2,sets)
                        elif main:
                            sets=min(2,sets)
                    if main and not e.is_bodyweight and goal in {"gain_muscle","recompose","lose_fat"}:
                        if level=="advanced":
                            reps=("6-8","10-12","8-10")[variation_index%3]
                        elif goal=="gain_muscle":
                            reps=("8-10","10-12")[variation_index%2]
                rest=120 if role in {"knee","hip","press","row","vertical_press","vertical_pull"} and level!="beginner" else 90
                if sid=="Plank":
                    reps="20-30";unit="seconds"
                if sid=="NEXTLY_Wall_Pushup":
                    reps="5-10"
                if sid=="Pushups":
                    high=min(12,ability["Pushups"]-2)
                    reps=f"{min(8,max(1,high-4))}-{high}"
                if sid=="Pullups":
                    high=min(8,ability["Pullups"]-2)
                    reps=f"{min(5,max(1,high-1))}-{high}"
                if sid=="Dead_Bug":
                    reps="6-10"
                note=ROLE_TEXT[role]+". Начни с 2–3 повторов в запасе, прекращай подход при потере техники."
                if sid=="NEXTLY_Wall_Pushup":
                    note="Проверка стартового уровня. Сохраняй 2–3 повтора в запасе; когда легко, переходи к устойчивой высокой опоре, затем к полу."
                if sid=="Band_Assisted_Pull-Up":
                    note="Вертикальная тяга с помощью. Запиши резинку и положение опоры; 2–3 повтора в запасе."
                if priority in SPECIALTIES:
                    note=ROLE_TEXT[role]+". Подсобка к приоритету, оставляй 3–4 повтора в запасе; не доводи до отказа."
                    if sid=="NEXTLY_Wall_Pushup":
                        note="Посильный жим от стены. Оставляй 3–4 повтора в запасе; не считай его заменой целевому движению."
                    if role=="row" and sid in SUPPORTED_ROWS:
                        note="Тяга с опорой или сидя: работа спины без дополнительной тяжёлой тяги в наклоне."
                if sid in {"Alternating_Floor_Press","Split_Squat_with_Dumbbells","Bodyweight_Walking_Lunge","Standing_Leg_Curl","Dumbbell_Seated_One-Leg_Calf_Raise","One-Arm_Dumbbell_Row","Cable_One_Arm_Tricep_Extension","Single_Leg_Glute_Bridge","Glute_Kickback","Dead_Bug","Kettlebell_One-Legged_Deadlift","One-Arm_Kettlebell_Row","One-Arm_Kettlebell_Floor_Press"}:
                    note+=" На каждую сторону."
                items.append(dict(exercise_id=e.id,source_id=sid,name=e.name,sets=sets,reps=reps,unit=unit,rest_seconds=rest,
                    role=ROLE_TEXT[role],notes=note,priority=False))
                used.add(sid)
                break
        days.append(dict(name=name if priority in SPECIALTIES else f"{name} {chr(65+n//2 if general and count==4 else 65+n)}",exercises=items))
    return days
