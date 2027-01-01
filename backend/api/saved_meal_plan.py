"""Durable snapshot of a user's generated meal plan and its inputs."""
import json
import math
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from backend.core import clock
from backend.core.meal_snapshot import has_catalog_metadata, validate_catalog_snapshot, validated_write_snapshot
from backend.core.nutrition import MIN_CALORIES, OLD_GOALS
from backend.core.meal_recommendation import DIETS, PROFILE_TAGS, parse_text
from backend.api.deps import get_or_create_user, telegram_user
from backend.api.subscription import require_pro
from backend.database.db import AsyncSession, get_session
from backend.database import economy as economy_v2
from backend.database.models import FoodLog, MealPreferences, Outbox, Product, Profile, SavedMealPlan, User

router = APIRouter(prefix="/api/meal-plan")
MAX_BYTES = 256 * 1024


class SavedPlanIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    input: dict
    plan: dict
    # the first day; a later one while the current plan still runs: the new plan waits its turn ("queued")
    start: date | None = None

NUTRIENTS = ("kcal", "protein_g", "fat_g", "carbs_g")
SLOTS = ("breakfast", "lunch", "snack", "dinner")


def finite_number(value, *, minimum=0, maximum=None):
    """JSON booleans and numeric strings are not measured quantities."""
    try:
        return type(value) in (int, float) and math.isfinite(value) and value >= minimum and (maximum is None or value <= maximum)
    except OverflowError:
        return False


def plausible_meal(grams, nutrition):
    # Reject only gross impossible values, without inventing nutrient precision:
    # grams represent mixed raw/cooked ingredients and macros are rounded.
    return (finite_number(grams, minimum=1e-6, maximum=5000)
            and all(finite_number(nutrition.get(k), maximum=10000) for k in NUTRIENTS)
            and sum(nutrition[k] for k in NUTRIENTS[1:]) <= grams + 3
            and nutrition["kcal"] <= 10 * grams + 5)


def validate_snapshot(body: SavedPlanIn) -> dict:
    """Reject malformed snapshots before saving, not when logging a meal later.

    Validation here (rather than in a Pydantic field error that echoes user input)
    also keeps JSON NaN/Infinity out of the error response itself.
    Legacy clients can omit optional metadata such as day totals or product IDs.
    A historical empty snapshot is accepted for compatibility but contains no meals to log.
    """
    payload = body.model_dump(exclude={"start"})
    try:
        encoded = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8")
    except (ValueError, UnicodeEncodeError, RecursionError, OverflowError):
        raise HTTPException(422, "Некорректные данные рациона")
    if len(encoded) > MAX_BYTES:
        raise HTTPException(422, "Рацион слишком большой")
    plan = body.plan
    invalid = HTTPException(422, "В рационе не хватает корректных данных для записи")
    if not isinstance(body.input.get("allergies"), str) or any(not isinstance(plan.get(k), list) for k in ("days", "shopping", "warnings")):
        raise invalid
    for day in plan["days"]:
        if not isinstance(day, dict) or not isinstance(day.get("meals"), list) or not day["meals"]:
            raise invalid
        sums = dict.fromkeys(NUTRIENTS, 0)
        seen = set()
        for meal in day["meals"]:
            if not isinstance(meal, dict):
                raise invalid
            name, slot, ingredients, nutrition = (meal.get(k) for k in ("name", "meal", "ingredients", "nutrition"))
            if not isinstance(name, str) or not name.strip() or len(name) > 200 or slot not in SLOTS or slot in seen:
                raise invalid
            seen.add(slot)
            if not isinstance(ingredients, list) or not ingredients or any(not isinstance(i, dict) or not finite_number(i.get("grams"), minimum=1e-6, maximum=5000) for i in ingredients):
                raise invalid
            if not isinstance(nutrition, dict) or not plausible_meal(sum(i["grams"] for i in ingredients), nutrition):
                raise invalid
            for k in NUTRIENTS:
                sums[k] += nutrition[k]
            if "portions" in meal and not finite_number(meal["portions"], minimum=1e-6):
                raise invalid
            if meal.get("costRub") is not None and not finite_number(meal["costRub"]):
                raise invalid
        if "totals" in day and (not isinstance(day["totals"], dict) or any(not finite_number(day["totals"].get(k)) or abs(day["totals"][k] - sums[k]) > 1e-5 for k in NUTRIENTS)):
            raise invalid
    for item in plan["shopping"]:
        if not isinstance(item, dict) or not finite_number(item.get("grams")):
            raise invalid
        for key in ("packs", "packGrams", "costRub"):
            if key in item and not (key == "costRub" and item[key] is None) and not finite_number(item[key]):
                raise invalid
    for key in ("budgetRub", "basketCostRub", "portionCostRub"):
        if plan.get(key) is not None and not finite_number(plan[key]):
            raise invalid
    if has_catalog_metadata(payload):
        try:
            validate_catalog_snapshot(plan, body.input)
        except (ValueError, KeyError, TypeError, OverflowError):
            raise HTTPException(422, "Рацион не совпадает со справочником продуктов или расчётом покупок")
    return payload


def promote(payload: dict, today: date) -> dict | None:
    """The payload with a waiting plan put in place once its day has come; None when nothing changes."""
    queued = payload.get("queued")
    if not queued or date.fromisoformat(queued["start"]) > today:
        return None
    return {"input": queued["input"], "plan": queued["plan"], "_tracking": {"start": queued["start"], "logs": {}}}


async def restrictions_changed(session: AsyncSession, user: User, payload: dict) -> bool:
    """An old plan is not a new recommendation under changed restrictions.

    Compare the current, explicit constraints to the inputs validated at creation.
    Keep the saved snapshot and diary intact, including old unchecked snapshots.
    Ordinary votes remain preferences for the *next* plan (set_vote mirrors IDs).
    """
    inp = payload.get("input") or {}
    profile = await session.get(Profile, user.id)
    prefs = await session.get(MealPreferences, user.id)
    current_a = parse_text(prefs.allergies if prefs and user.health_consent_at else "")
    required = {PROFILE_TAGS.get(a, a) for a in (profile.allergies or [])} if profile and user.health_consent_at else set()
    plan_a = parse_text(inp.get("allergies", ""))
    if (required or current_a[0] or current_a[1] or current_a[2]) and (
        "catalogVersion" not in payload.get("plan", {}) or current_a[2] or plan_a[2]
        or not (required | current_a[0]).issubset(plan_a[0])
        or not current_a[1].issubset(plan_a[1])
    ):
        return True
    if prefs:
        current_d = parse_text(prefs.disliked)
        plan_d = parse_text(inp.get("disliked", ""))
        if (current_d[2] or not current_d[0].issubset(plan_d[0] | plan_a[0])
            or not current_d[1].issubset(plan_d[1] | plan_a[1])
            or not set(DIETS.get(prefs.dietary_type, ())).issubset(DIETS.get(inp.get("dietary", "omnivore"), ()))
            or not set(prefs.disliked_recipe_ids or ()).issubset(inp.get("dislikedRecipeIds", []) or [])):
            return True
    return False


@router.get("")
async def get_saved_plan(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    # Promotion is also a writer; serialize against concurrent plan updates.
    row = await session.scalar(select(SavedMealPlan).where(SavedMealPlan.user_id == user.id).with_for_update())
    if not row:
        return None
    if (promoted := promote(row.payload, clock.today())) is not None:
        row.payload = promoted
        await session.commit()
    out = {k: v for k, v in row.payload.items() if k in ("input", "plan")}
    out["start"] = (row.payload.get("_tracking") or {}).get("start")
    out["next_start"] = (row.payload.get("queued") or {}).get("start")
    if await restrictions_changed(session, user, row.payload):
        out["restrictions_changed"] = True
    return out


@router.put("")
async def put_saved_plan(body: SavedPlanIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    payload = validate_snapshot(body)
    user = await get_or_create_user(tg, session)
    # Serialize consent changes and plan writes on the same user row.
    user = await session.scalar(select(User).where(User.id == user.id).with_for_update().execution_options(populate_existing=True))
    if not user.consent_at:
        raise HTTPException(403, "Для сохранения необходимо согласие на обработку данных")
    require_pro(user)
    previous = await session.scalar(select(SavedMealPlan).where(SavedMealPlan.user_id == user.id).with_for_update())
    try:
        # Legacy reads/diary confirmations still work. Only an exact repeat of
        # the user's previously stored unchecked snapshot can bypass the new
        # catalog contract; new and changed snapshots always need that contract.
        payload = validated_write_snapshot(payload, previous.payload if previous else None)
    except (ValueError, KeyError, TypeError, OverflowError):
        raise HTTPException(422, "Пересоберите рацион по актуальному справочнику продуктов")
    accepted = {key: payload[key] for key in ("input", "plan")}
    profile = await session.get(Profile, user.id)
    # New or repeated menus cannot omit a mandatory known questionnaire allergy. Existing reads/history stay intact.
    if user.health_consent_at and profile and profile.allergies:
        required = {PROFILE_TAGS.get(a, a) for a in profile.allergies}
        declared, _, unknown = parse_text(accepted["input"]["allergies"])
        if unknown or not required.issubset(declared) or "catalogVersion" not in payload["plan"]:
            raise HTTPException(422, "Обнови ограничения из анкеты и пересобери рацион")
    if previous and (previous.payload.get("input"), previous.payload.get("plan")) == (accepted["input"], accepted["plan"]):
        # Repeating is not permission to relax newly saved restrictions. A new
        # generated menu can explicitly change ordinary tastes in the questionnaire.
        prefs = await session.get(MealPreferences, user.id)
        if prefs:
            current_a = parse_text(prefs.allergies if user.health_consent_at else "")
            current_d = parse_text(prefs.disliked)
            plan_a = parse_text(accepted["input"]["allergies"])
            plan_d = parse_text(accepted["input"].get("disliked", ""))
            diet = accepted["input"].get("dietary", "omnivore")
            if (current_a[2] or current_d[2] or not current_a[0].issubset(plan_a[0])
                or not current_a[1].issubset(plan_a[1]) or not current_d[0].issubset(plan_d[0]|plan_a[0])
                or not current_d[1].issubset(plan_d[1]|plan_a[1])
                or not set(DIETS.get(prefs.dietary_type, ())).issubset(DIETS.get(diet, ()))
                or not set(prefs.disliked_recipe_ids or ()).issubset(accepted["input"].get("dislikedRecipeIds", []))):
                raise HTTPException(422, "Ограничения изменились. Составь новый рацион.")
    if "catalogVersion" in payload["plan"]:
        if profile is not None:
            if date.today().year - profile.birth_year < 18:
                raise HTTPException(422, "Автоматический подбор рациона доступен с 18 лет")
            goal = body.input.get("targetGoal") or ("weight_loss" if body.input.get("goalLabel") == "Снизить вес" else OLD_GOALS.get(profile.goal, profile.goal))
            if goal in ("weight_loss", "fat_loss") and profile.weight_kg / (profile.height_cm/100)**2 < 18.5:
                raise HTTPException(422, "Автоматический дефицит при низком весе недоступен")
            minimum = MIN_CALORIES.get(body.input.get("targetSex"), MIN_CALORIES[profile.sex])
            calories = body.input["calories"]
            shifts = body.input.get("dayCarbShifts")
            factors = body.input.get("dayFactors")
            daily_min = min((calories + 4*v for v in shifts), default=calories) if shifts is not None else min((calories*v for v in factors), default=calories) if factors is not None else calories
            if calories < minimum or daily_min < minimum-1e-8:
                raise HTTPException(422, "Ориентир рациона ниже допустимой границы приложения")
    if accepted["input"]["allergies"].strip() and not user.health_consent_at:
        raise HTTPException(403, "Для сохранения аллергий необходимо согласие на обработку данных о здоровье")
    today = clock.today()
    if body.start and not today - timedelta(days=1) <= body.start <= today + timedelta(days=14):
        raise HTTPException(422, "Начало рациона — от вчера до двух недель вперёд")
    running = previous and (end := plan_end_day(previous.payload)) is not None and end >= today
    if body.start and body.start > today and running:
        # the current plan keeps its days; this one starts after it
        payload = {**{k: v for k, v in previous.payload.items() if k != "queued"},
                   "queued": {**payload, "start": body.start.isoformat()}}
    else:
        same = previous and previous.payload.get("plan") == payload["plan"]
        tracking = previous.payload.get("_tracking") if same and not body.start else None
        payload["_tracking"] = tracking or {"start": (body.start or today).isoformat(), "logs": {}}
    stmt = insert(SavedMealPlan).values(user_id=user.id, payload=payload)
    await session.execute(stmt.on_conflict_do_update(index_elements=[SavedMealPlan.user_id], set_={"payload": stmt.excluded.payload}))
    persons = accepted["input"].get("persons")
    if type(persons) is int and persons > 1 and accepted["plan"]["shopping"] and not await session.scalar(
            select(Outbox.id).where(Outbox.user_id == user.id, Outbox.kind == "shoptip").limit(1)):
        # once: a plan for a family — the list can go to the family chat, where whoever buys ticks it off
        session.add(Outbox(telegram_id=user.telegram_id, user_id=user.id, kind="shoptip", text=SHOP_TIP))
    await session.commit()
    return accepted


SHOP_TIP = ("🛒 Рацион на семью сохранён, список покупок готов.\n\n"
            "Отправь его в ваш семейный чат: кто купил — отмечает товар прямо в сообщении, и у всех список обновится. "
            "Кнопка «Отправить список в чат» — под списком продуктов в рационе.\n\n"
            "Если меня ещё нет в семейном чате — /group.")


class MealConfirmation(BaseModel):
    completed: bool
    away: bool = False  # «ем вне дома»: not eaten from the plan, not counted as missed either
    portion: float = Field(1, ge=0.3, le=2)  # the rest of the day re-balanced: a smaller or bigger plate than planned


async def _current_plan(session: AsyncSession, user_id: int, lock: bool = False):
    query = select(SavedMealPlan).where(SavedMealPlan.user_id == user_id)
    if lock:
        query = query.with_for_update()
    row = await session.scalar(query)
    if not row:
        return None, None, None
    if (promoted := promote(row.payload, clock.today())) is not None:
        row.payload = promoted
        await session.flush()
    payload = dict(row.payload)
    tracking = dict(payload.get("_tracking") or {"start": clock.today().isoformat(), "logs": {}})
    try:
        index = (clock.today() - date.fromisoformat(tracking["start"])).days
        days = payload["plan"]["days"]
        day = days[index] if 0 <= index < len(days) else None
    except (KeyError, TypeError, ValueError, IndexError):
        raise HTTPException(422, "Не удалось прочитать сохранённый рацион")
    if index < 0:
        tracking["upcoming"] = tracking["start"]
    return row, tracking, day


@router.get("/today")
async def plan_today(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    row, tracking, day = await _current_plan(session, user.id, lock=True)
    if not row:
        return None
    if "_tracking" not in row.payload:
        row.payload = {**row.payload, "_tracking": {k: v for k, v in tracking.items() if k != "upcoming"}}
    stale = await restrictions_changed(session, user, row.payload)
    await session.commit()
    if stale:
        return {"finished": False, "meals": [], "restrictions_changed": True}
    if day is None:
        if tracking.get("upcoming"):
            return {"finished": False, "upcoming": tracking["upcoming"], "meals": []}
        return {"finished": True, "next_start": (row.payload.get("queued") or {}).get("start"), "meals": []}
    logs = tracking.get("logs", {}).get(clock.today().isoformat(), {})
    existing = set((await session.scalars(select(FoodLog.id).where(FoodLog.user_id == user.id, FoodLog.id.in_(list(logs.values()))))).all()) if logs else set()
    away = set(tracking.get("away", {}).get(clock.today().isoformat(), []))
    taste = row.payload.get("input") or {}
    vote = lambda rid: "like" if rid in (taste.get("likedRecipeIds") or []) else "dislike" if rid in (taste.get("dislikedRecipeIds") or []) else None
    return {"finished": False, "day": day.get("day"), "meals": [{**meal, "completed": logs.get(str(i)) in existing, "logged_id": logs.get(str(i)) if logs.get(str(i)) in existing else None, "away": str(i) in away, "vote": vote(meal.get("id"))}
                                                               for i, meal in enumerate(day.get("meals", []))]}


@router.put("/today/{meal_index}")
async def confirm_plan_meal(meal_index: int, body: MealConfirmation, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await economy_v2.lock_owner(session,user.id)
    row, tracking, day = await _current_plan(session, user.id, lock=True)
    meals = day.get("meals", []) if isinstance(day, dict) else []
    if not row or meal_index < 0 or meal_index >= len(meals):
        raise HTTPException(404, "Блюдо в рационе на сегодня не найдено")
    meal = meals[meal_index]
    logs = dict(tracking.get("logs", {})); today = clock.today().isoformat(); day_logs = dict(logs.get(today, {})); key = str(meal_index)
    existing = await session.get(FoodLog, day_logs[key]) if key in day_logs else None
    if existing and existing.user_id != user.id:
        raise HTTPException(409, "Ошибка связи с дневником")
    if body.completed and not existing:
        if await restrictions_changed(session, user, row.payload):
            raise HTTPException(409, "Ограничения изменились. Пересобери рацион или запиши съеденное вручную.")
        try:
            name = meal["name"]
            slot = meal["meal"]
            base_grams = sum(float(item["grams"]) for item in meal["ingredients"])
            grams = base_grams * body.portion
            nutrition = {k: float(meal["nutrition"][k]) * body.portion for k in ("kcal", "protein_g", "fat_g", "carbs_g")}
            if not isinstance(name, str) or not name.strip() or len(name) > 200 or slot not in ("breakfast", "lunch", "snack", "dinner") or not plausible_meal(grams, nutrition):
                raise ValueError()
        except (TypeError, KeyError, ValueError, OverflowError):
            raise HTTPException(422, "В блюде не хватает корректных данных для записи")
        product = Product(name=name, owner_user_id=user.id, category="Блюда из рациона", portion_g=base_grams, portion_name="порция", **{k: v * 100 / grams for k, v in nutrition.items()})
        session.add(product); await session.flush()
        entry = FoodLog(user_id=user.id, product_id=product.id, amount_g=grams, unit="порция", qty=round(body.portion, 2), meal_type=slot,
                        snack_slot="16:00" if slot == "snack" else None)
        session.add(entry); await session.flush(); day_logs[key] = entry.id
    elif not body.completed:
        if existing:
            await session.delete(existing)
        day_logs.pop(key, None)
    away = dict(tracking.get("away", {}))
    day_away = [k for k in away.get(today, []) if k != key] + ([key] if body.away and not body.completed else [])
    away = {d: v for d, v in away.items() if d >= (clock.today() - timedelta(days=30)).isoformat()}  # old days drop off
    away[today] = day_away
    logs[today] = day_logs; tracking["logs"] = logs; tracking["away"] = away; tracking.pop("upcoming", None)
    row.payload = {**row.payload, "_tracking": tracking}
    await session.commit()
    return {"completed": body.completed, "away": body.away and not body.completed}


class VoteIn(BaseModel):
    recipe_id: str = Field(min_length=1, max_length=64)
    vote: Literal["like", "dislike"] | None = None


@router.post("/vote")
async def vote_dish(body: VoteIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """👍 / 👎 after a planned dish: liked ones come more often in the next plans, disliked ones not at all.
    Kept in the answers and in the saved plan's input (the next plan is made from it)."""
    user = await get_or_create_user(tg, session)
    await set_vote(session, user.id, body.recipe_id, body.vote)
    await session.commit()
    return {"vote": body.vote}


async def set_vote(session: AsyncSession, user_id: int, rid: str, vote: str | None) -> None:
    """A dish into the user's liked or disliked ones (or out of both): in the answers and the saved plan's input."""
    def apply(liked: list, disliked: list) -> tuple[list, list]:
        liked, disliked = [x for x in liked if x != rid], [x for x in disliked if x != rid]
        return liked + [rid] * (vote == "like"), disliked + [rid] * (vote == "dislike")

    if prefs := await session.get(MealPreferences, user_id):
        prefs.liked_recipe_ids, prefs.disliked_recipe_ids = apply(prefs.liked_recipe_ids or [], prefs.disliked_recipe_ids or [])
    if row := await session.scalar(select(SavedMealPlan).where(SavedMealPlan.user_id == user_id).with_for_update()):
        payload = json.loads(json.dumps(row.payload))  # a fresh copy: in-place changes to the JSON wouldn't be saved
        for key in ("input", "queued"):
            part = payload.get(key)
            target = part if key == "input" else (part or {}).get("input")
            if isinstance(target, dict):
                target["likedRecipeIds"], target["dislikedRecipeIds"] = apply(target.get("likedRecipeIds") or [], target.get("dislikedRecipeIds") or [])
        row.payload = payload


class PollDish(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=80)


class PollIn(BaseModel):
    group_id: int
    dishes: list[PollDish] = Field(min_length=1, max_length=30)


@router.post("/poll")
async def menu_poll(body: PollIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """The plan's dishes to the family chat for a vote (the bot sends it, see backend.bot.outbox)."""
    from backend.database.models import GroupChat, GroupMember, MenuPoll

    user = await get_or_create_user(tg, session)
    g = await session.get(GroupChat, body.group_id)
    if g is None or not g.active or not await session.get(GroupMember, (g.id, user.id)):
        raise HTTPException(404, "Этого чата нет среди твоих — добавь бота в чат и нажми там «Участвую»")
    poll = MenuPoll(user_id=user.id, chat_id=g.chat_id, dishes=[{"id": d.id, "name": d.name.strip(), "votes": {}} for d in body.dishes])
    session.add(poll)
    await session.flush()
    session.add(Outbox(telegram_id=g.chat_id, kind="menupoll", text=str(poll.id), user_id=user.id))
    await session.commit()
    return {"ok": True, "id": poll.id}


def render_poll(poll, author: str) -> tuple[str, list[list[tuple[str, str]]]]:
    """The vote message and its buttons: a row per dish, 👍 with the dish's name and 👎, each with its count."""
    import html

    count = lambda d, v: sum(1 for x in d["votes"].values() if x == v)
    text = f"🗳 <b>Меню на неделю</b> · от {html.escape(author)}\n\nГолосуйте за блюда: что наберёт больше 👍, будет чаще, а с перевесом 👎 — уйдёт из следующего рациона.\n"
    text += "\n".join(f"{html.escape(d['name'])} — 👍 {count(d, 'up')} · 👎 {count(d, 'down')}" for d in poll.dishes)
    rows = [[(f"👍 {d['name'][:26]}", f"mv:{poll.id}:{k}:up"), (f"👎 {count(d, 'down') or ''}".strip(), f"mv:{poll.id}:{k}:down")]
            for k, d in enumerate(poll.dishes)]
    return text, rows


async def cast(session: AsyncSession, poll, index: int, voter: int, vote: str) -> bool:
    """One person's vote on a dish (the same tap again takes it back); the balance goes to the sender's tastes."""
    if not 0 <= index < len(poll.dishes) or vote not in ("up", "down"):
        return False
    dishes = json.loads(json.dumps(poll.dishes))  # a fresh copy: in-place changes to the JSON wouldn't be saved
    votes = dishes[index]["votes"]
    if votes.get(str(voter)) == vote:
        votes.pop(str(voter))
    else:
        votes[str(voter)] = vote
    poll.dishes = dishes
    balance = sum(1 if v == "up" else -1 for v in votes.values())
    if balance:
        await set_vote(session, poll.user_id, dishes[index]["id"], "like" if balance > 0 else "dislike")
    return True


async def adherence(session: AsyncSession, user_id: int) -> dict | None:
    """How the current plan is kept so far: planned dishes up to today (a day's whole menu once it's over, today's ones
    already ticked), eaten from the plan, and «вне дома» ones that don't count either way."""
    row = await session.get(SavedMealPlan, user_id)
    tracking = (row.payload.get("_tracking") or {}) if row else {}
    try:
        start, days = date.fromisoformat(tracking["start"]), row.payload["plan"]["days"]
    except (KeyError, TypeError, ValueError):
        return None
    today = clock.today()
    logs, away_by_day = tracking.get("logs", {}), tracking.get("away", {})
    ids = [i for d in logs.values() for i in d.values()]
    alive = set(await session.scalars(select(FoodLog.id).where(FoodLog.user_id == user_id, FoodLog.id.in_(ids)))) if ids else set()
    planned = done = away = 0
    for i, day in enumerate(days):
        d = start + timedelta(days=i)
        if d > today:
            break
        key = d.isoformat()
        eaten = sum(1 for x in logs.get(key, {}).values() if x in alive)
        out = len(away_by_day.get(key, []))
        planned += len(day.get("meals", [])) if d < today else eaten + out
        done += eaten
        away += out
    if planned - away <= 0:
        return None
    return {"start": start.isoformat(), "days": len(days), "planned": planned - away, "done": done, "away": away,
            "percent": round(100 * done / (planned - away))}


def plan_end_day(payload: dict) -> date | None:
    """The plan's last day, by when it was saved."""
    try:
        return date.fromisoformat(payload["_tracking"]["start"]) + timedelta(days=len(payload["plan"]["days"]) - 1)
    except (KeyError, TypeError, ValueError):
        return None


def day_on(payload: dict, on: date) -> tuple[dict | None, dict | None]:
    """The plan's day for a date and the day before it (None outside the plan), a waiting plan included."""
    payload = promote(payload, on) or payload
    try:
        start = date.fromisoformat(payload["_tracking"]["start"])
        days = payload["plan"]["days"]
    except (KeyError, TypeError, ValueError):
        return None, None
    at = lambda i: days[i] if 0 <= i < len(days) else None  # noqa: E731
    i = (on - start).days
    return at(i), at(i - 1)
