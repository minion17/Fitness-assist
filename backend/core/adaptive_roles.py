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
    "row": ("Seated_Cable_Rows", "Leverage_Iso_Row", "Bent_Over_Two-Dumbbell_Row", "One-Arm_Kettlebell_Row", "Bent_Over_Barbell_Row"),
    "vertical_pull": ("Close-Grip_Front_Lat_Pulldown", "Wide-Grip_Lat_Pulldown", "Band_Assisted_Pull-Up", "Pullups"),
    "vertical_press": ("Leverage_Shoulder_Press", "Cable_Shoulder_Press", "Standing_Dumbbell_Press", "Barbell_Shoulder_Press", "Shoulder_Press_-_With_Bands"),
    "hamstrings": ("Seated_Leg_Curl", "Lying_Leg_Curls", "Standing_Leg_Curl"),
    "glutes": ("Barbell_Glute_Bridge", "Hip_Lift_with_Band", "Butt_Lift_Bridge", "Single_Leg_Glute_Bridge", "Glute_Kickback"),
    "core": ("Dead_Bug", "Plank", "Crunches"),
    "biceps": ("Dumbbell_Bicep_Curl", "Machine_Bicep_Curl"),
    "triceps": ("Triceps_Pushdown", "Kettlebell_Overhead_Triceps_Extension"),
    "calves": ("Seated_Calf_Raise", "Dumbbell_Seated_One-Leg_Calf_Raise", "Standing_Barbell_Calf_Raise"),
}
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
    "Parallel_Bar_Dip": "press", "Pushups": "press", "NEXTLY_Wall_Pushup": "press",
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

def basic_days(profile, goal, priority, count, source_map, anchors):
    level=level_for(profile)
    known_push=getattr(profile,"pushups",None) in {"10_20","gt20"}
    known_pull=getattr(profile,"pullups",None) in {"6_10","gt10"}
    # A novice with no known successful floor push-up is offered a loadable
    # press or wall press, not an arbitrary number of full push-ups.
    def permitted(sid,e):
        if sid=="Pushups" and level=="beginner" and not known_push:
            return False
        if sid=="Pullups" and not known_pull:
            return False
        return (e.difficulty=="beginner" or level!="beginner" and e.difficulty=="intermediate"
                or level=="beginner" and sid in CALIBRATABLE)
    general=priority=="none"
    days=[]
    for n in range(count):
        anchor_ids=set(anchors[n])
        occupied={ANCHOR_ROLES[s] for s in anchor_ids if s in ANCHOR_ROLES}
        # Upper/lower for four general days if there's enough resistance;
        # strength-focus days remain whole-body support, not a random PPL overlay.
        if general and count==4:
            name="Верх тела" if n%2==0 else "Низ тела"
            roles=(["press","row","vertical_pull","vertical_press","core"] if n%2==0 else
                   ["knee","hip","hamstrings","core","calves"])
        elif priority=="streetlifting":
            name="Силовая"
            roles=["knee","hip","core","row"]
        else:
            name="Всё тело" if general else "Силовая"
            roles=["knee","press","row","hip","vertical_pull","vertical_press","core"]
            if general and (getattr(profile,"session_minutes",None) or 45)<=25 and n%2:
                roles=["hip","press","row","knee","vertical_pull","vertical_press","core"]
        if "vertical_pull" in occupied:
            # A floor push remains useful; a second similar vertical pull is not needed.
            roles=[r for r in roles if r!="vertical_pull"]
        if "press" in occupied:
            roles=[r for r in roles if r not in {"press","vertical_press"}]
        for focus in getattr(profile,"focus",None) or []:
            for role in FOCUS_ROLES.get(focus,()):
                if role not in roles and (name!="Верх тела" or role not in {"glutes","hamstrings","calves"}) and (name!="Низ тела" or role in {"glutes","hamstrings","calves","core"}):
                    roles.insert(min(4,len(roles)),role)
        items=[]; used=set()
        for role in roles:
            if role in occupied:
                continue
            opts=ROLE_OPTIONS[role]
            for sid in opts:
                e=source_map.get(sid)
                if e is None or sid in used or sid in anchor_ids or not permitted(sid,e):
                    continue
                # A row missing because of no equipment is a real limitation,
                # not an invitation to select a random isolation movement.
                reps="8-12"; unit="reps"
                sets=2 if level=="beginner" or goal=="maintain" else 3
                if role=="core" or role in {"biceps","triceps","calves","hamstrings","glutes"}:
                    sets=2
                rest=120 if role in {"knee","hip","press","row","vertical_press","vertical_pull"} and level!="beginner" else 90
                if sid=="Plank":
                    reps="20-30";unit="seconds"
                if sid=="NEXTLY_Wall_Pushup":
                    reps="5-10"
                if sid=="Dead_Bug":
                    reps="6-10"
                note=ROLE_TEXT[role]+". Начни с 2–3 повторов в запасе, прекращай подход при потере техники."
                if sid=="NEXTLY_Wall_Pushup":
                    note="Проверка стартового уровня. Сохраняй 2–3 повтора в запасе; когда легко, переходи к устойчивой высокой опоре, затем к полу."
                if sid=="Band_Assisted_Pull-Up":
                    note="Вертикальная тяга с помощью. Запиши резинку и положение опоры; 2–3 повтора в запасе."
                if sid in {"Single_Leg_Glute_Bridge","Glute_Kickback","Dead_Bug","Kettlebell_One-Legged_Deadlift","One-Arm_Kettlebell_Row","One-Arm_Kettlebell_Floor_Press"}:
                    note+=" На каждую сторону."
                items.append(dict(exercise_id=e.id,source_id=sid,name=e.name,sets=sets,reps=reps,unit=unit,rest_seconds=rest,
                    role=ROLE_TEXT[role],notes=note,priority=False))
                used.add(sid)
                break
        days.append(dict(name=f"{name} {chr(65+n//2 if general and count==4 else 65+n)}",exercises=items))
    return days
