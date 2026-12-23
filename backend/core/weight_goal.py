"""Keep the weight at the moment a specific target is set; weigh-ins cannot reset it."""
from backend.core import clock


def set_weight_goal(profile, target: float | None, weight: float) -> None:
    if target is None:
        profile.weight_goal_start_kg = None
        profile.weight_goal_started_on = None
    elif profile.target_weight_kg != target or profile.weight_goal_start_kg is None:
        profile.weight_goal_start_kg = weight
        profile.weight_goal_started_on = clock.today()
    profile.target_weight_kg = target
