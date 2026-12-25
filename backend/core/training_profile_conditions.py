"""Keep a verified program's conditions fixed; detect material changes.

Weight, nutrition log and cosmetic profile changes are deliberately excluded:
a weigh-in should never invalidate a planned workout.
"""
from datetime import date


def training_profile_conditions(profile):
    return {**{key:getattr(profile,key,None) for key in ("goal","experience","place","squats","pushups","pullups")},
            "focus":sorted(set(getattr(profile,"focus",None) or []))}


def conditions_changed(profile, context):
    if profile is None:
        return "Уточни анкету перед автоматическим продолжением." if context.get("request") else None
    year=getattr(profile,"birth_year",None)
    if getattr(profile,"injury",None) not in (None,"","none") or (year is not None and date.today().year-year<=18):
        return "Указано ограничение. Автоматическое продолжение недоступно; уточни анкету."
    if ("profile_equipment" in context and sorted(profile.equipment or [])!=context["profile_equipment"]
            or "profile_session_minutes" in context and profile.session_minutes!=context["profile_session_minutes"]):
        return "Оборудование или время изменились. Сформируй новый план с актуальными условиями."
    if "profile_conditions" in context and training_profile_conditions(profile)!=context["profile_conditions"]:
        return "Цель, акцент, опыт или оценка возможностей изменились. Сформируй новую программу с актуальными условиями."
    return None
