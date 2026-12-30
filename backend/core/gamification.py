"""Reward rules and XP/level math. No DB access here — see backend/database/rewards.py."""

# event_type -> XP. Add rules here; unknown event types are rejected.
RULES: dict[str, int] = {
    "meal_logged": 10,
    "daily_nutrition_goal": 30,  # a finished day within ±10% of the calorie norm (api/quests.py settle_norm)
    "workout_completed": 50,
    "workout_logged": 25,  # written in afterwards: nothing proves it happened, so half, once a day, not in duels/group ratings
    "body_measurement": 15,
    "water_goal": 10,
    "daily_habits_goal": 20,  # all active user habits; never paid per tap
    "streak_week": 20,  # every 7 days in a row (also earns a streak freeze)
    "achievement": 25,
    "duel_win": 40,  # no stakes: the loser keeps everything; the winner also gets BOOST for a day
    "friend_invited": 50,
    # weekly tasks: one rule per reward size (award_xp takes amounts from here)
    "quest_30": 30,
    "quest_50": 50,
    "quest_80": 80,
    "quests_all": 50,  # all three of the week done
    "personal_record": 15,  # a set better than every earlier one of that exercise (capped: 3 a day)
    "challenge_done": 50,  # a group challenge with friends finished with 80%+ of the days ticked
    "month_done": 100,  # the challenge of the month: its goal reached
    "product_shared": 25,  # a product you added was confirmed by 2+ other people and joined the shared catalog  # when the invited friend fills the profile (not on the click: no farming with empty accounts)
}

BOOST = 1.5  # XP multiplier after a duel win
BOOST_HOURS = 24
BOOST_MAX_BONUS = 50  # the most a boost adds in all: a won duel can't be turned into a day of x1.5 farming
NOT_BOOSTED = {"daily_habits_goal", "workout_logged", "duel_win", "friend_invited", "quest_30", "quest_50", "quest_80", "quests_all", "product_shared", "personal_record", "challenge_done", "month_done"}
MAX_INVITE_REWARDS = 10
CAP_WINDOW_HOURS = 20
DAY, WEEK, MONTH = CAP_WINDOW_HOURS, 24 * 7, 24 * 30
# XP buys things (SHOP) and runs leagues, ratings and quests, so nothing may be farmed: event_type -> (how many, per how many
# rolling hours). A day is 20 hours: rewards are keyed by the local date, and changing the timezone must not pay a day twice.
CAPS: dict[str, tuple[tuple[int, int], ...]] = {
    "meal_logged": ((4, DAY),), "water_goal": ((1, DAY),), "daily_nutrition_goal": ((7, WEEK),),
    "daily_habits_goal": ((1, DAY),), "product_shared": ((5, DAY),),
    "personal_record": ((2, DAY), (5, WEEK)),  # half a kilo more every day is a tap, not five records
    "workout_completed": ((1, DAY), (6, WEEK)), "workout_logged": ((1, DAY),),
    "body_measurement": ((1, DAY), (3, WEEK)),  # and no reason to step on the scales every morning
    "streak_week": ((1, DAY),),  # backfilled days can't pay out weeks at once
    "challenge_done": ((2, MONTH),),  # ticked on trust
}
MIN_WORKOUT_SETS = 3
MIN_WORKOUT_MINUTES = 10  # from start to finish: three sets in a minute is a tap, not a workout

# What XP can buy. The level, leagues and ratings count all XP ever earned: spending never lowers them (User.xp_spent).
# A normal user makes ~600 XP a week, a diligent one ~1000. level: a style is free from this level on.
FREEZE_PRICE, FREEZE_EVERY_DAYS = 300, 7
STYLES = {  # how your name looks in ratings, and the ring around your picture: code -> (title, price, level)
    "neon": ("Неон", 800, 10), "flame": ("Пламя", 1000, 15), "aurora": ("Сияние", 1200, 20), "gold": ("Золото", 1500, 30),
}

# XP needed to go from level n to n+1: 100, 150, 200, ...
BASE_STEP = 100
STEP_GROWTH = 50


def xp_for_rule(event_type: str) -> int:
    try:
        return RULES[event_type]
    except KeyError:
        raise ValueError(f"unknown reward event: {event_type}")


def level_progress(xp: int) -> dict:
    """Level (from 1) and progress inside it for a total XP."""
    level, floor, step = 1, 0, BASE_STEP
    while xp >= floor + step:
        floor += step
        level += 1
        step += STEP_GROWTH
    return {"xp": xp, "level": level, "level_xp": xp - floor, "level_xp_needed": step}


# Stable codes and event keys preserve earned stages when a user takes a break.
EVOLUTIONS = {
    "iron_will": ("Железная воля", "workout_completed", (5, 25, 100, 250, 500), "Завершённые тренировки", "🏋️"),
    "personal_best": ("Личный рекорд", "personal_record", (1, 5, 15, 30, 60), "Личные рекорды", "🏆"),
    "food_habits": ("Осознанное питание", "daily_nutrition_goal", (7, 30, 90, 180, 365), "Дни выполнения цели по питанию", "🎯"),
    "like_water": ("Будь как вода", "water_goal", (7, 30, 90, 180, 365), "Дни выполнения личной нормы воды", "💧"),
}
