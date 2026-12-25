"""Conservative alternatives for a verified adaptive prescription.

The role is matched by curated source ID, not by the exercise's first muscle.
An alternative is a new movement, not evidence that the original goal was trained.
"""
from backend.core.adaptive_roles import ANCHOR_ROLES, ROLE_OPTIONS, CALIBRATABLE, bodyweight_capacity, level_for
from backend.core.programs import ALWAYS_AVAILABLE, required_equipment
from backend.core.training_intent import MACHINE_FLAGS, MACHINE_SOURCES, PRIORITIES


def movement_roles(sid):
    if sid in ANCHOR_ROLES:
        return {ANCHOR_ROLES[sid]}
    return {role for role, options in ROLE_OPTIONS.items() if sid in options}


def compatible_substitutes(original, candidates, profile, request, *, timed=False):
    if profile is None or getattr(profile,'injury',None) not in (None,'','none') or 'equipment' not in request:
        return []
    have=set(request['equipment']) | ALWAYS_AVAILABLE
    machine_access=request.get('machine_access') or {}
    machines=set().union(*(MACHINE_SOURCES.get(t,set()) for t in machine_access.get('types',[])))
    # A generic label cannot attest that a specific machine is present.
    have=(have-MACHINE_FLAGS) | (MACHINE_FLAGS if machines else set())
    ability=bodyweight_capacity(profile,request.get('benchmarks'))
    roles=movement_roles(original.source_id)
    anchors=PRIORITIES.get(request.get('priority','none'),([],set()))[0]
    result=[]
    for e in candidates:
        sid=e.source_id
        if e.id==original.id or e.owner_user_id is not None or not roles & movement_roles(sid):
            continue
        if (sid=='Plank') != timed or required_equipment(e)-have:
            continue
        if not e.equipment and not e.is_bodyweight:
            continue
        if set(e.equipment or []) & MACHINE_FLAGS and sid not in machines:
            continue
        if sid=='Band_Assisted_Pull-Up' and 'Резина' not in have:
            continue
        if sid=='Pullups' and (ability['Pullups'] or 0)<6 or sid=='Pushups' and (ability['Pushups'] or 0)<10:
            continue
        if sid=='Parallel_Bar_Dip' and (ability['Parallel_Bar_Dip'] or 0)<6:
            continue
        if e.difficulty not in {'beginner','intermediate'} or e.difficulty=='intermediate' and level_for(profile)=='beginner' and sid not in CALIBRATABLE:
            continue
        # Don't offer strict competition movements as a substitute for an assisted novice stage.
        if original.source_id=='Band_Assisted_Pull-Up' and sid=='Pullups' or original.source_id=='NEXTLY_Wall_Pushup' and sid=='Pushups':
            continue
        result.append(e)
    # Prefer the same type of resistance, then closest movement role. Never
    # equate the substitution with the benchmark or preserve its working weight.
    return sorted(result,key=lambda e:(e.is_bodyweight!=original.is_bodyweight, e.source_id in anchors, e.difficulty!='beginner', e.name))[:6]
