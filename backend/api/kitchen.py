"""Own meal sets ("Мой завтрак" in one tap) and home recipes (a dish from catalog products, logged per plate)."""
from datetime import date
from typing import Literal
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from backend.api.deps import get_or_create_user, telegram_user
from backend.api.quick_food import counted_for_current_product, local_start, product_out, validate_counted
from backend.core import clock
from backend.database.db import AsyncSession, get_session
from backend.database.models import FoodLog, MealSet, Product, Recipe, User, _search_text
from backend.database.food_history import amount_nutrients, day_totals, snapshot_of, snapshot_product
from backend.database.food_bulk import BulkFoodIn, begin_bulk, cancel_bulk, commit_bulk

router = APIRouter(prefix="/api")
MAX_SETS = 20
MEALS = ("breakfast", "lunch", "dinner", "snack")
MACROS = ("kcal", "protein_g", "fat_g", "carbs_g")


async def products(session: AsyncSession, user: User, ids: set[int]) -> dict[int, Product]:
    """The products the user may use: shared ones and their own."""
    rows = await session.scalars(select(Product).where(
        Product.id.in_(ids or [0]), Product.owner_user_id.is_(None) | (Product.owner_user_id == user.id)))
    return {p.id: p for p in rows}


def totals(pairs) -> dict:
    pairs = list(pairs)  # read once per macro
    """(product, grams) -> summed kcal and macros."""
    return {k: round(sum(getattr(p, k) * g / 100 for p, g in pairs), 1) for k in MACROS}


# ---- Meal sets ----

def set_snapshot(item: dict, product: Product) -> dict:
    # Old saved sets did not include a snapshot. Preserve the current available values.
    return item.get("nutrition_snapshot") or snapshot_product(product)


async def set_out(session: AsyncSession, user: User, s: MealSet, known: dict[int, Product] | None = None) -> dict:
    if known is None:
        known = await products(session, user, {i["product_id"] for i in s.items})
    available = [i for i in s.items if i["product_id"] in known]
    snapshots = [(i, set_snapshot(i, known[i["product_id"]])) for i in available]
    items = [{**{k: v for k, v in i.items() if k != "nutrition_snapshot"}, "name": snapshot["name"]}
             for i, snapshot in snapshots]
    return {"id": s.id, "name": s.name, "items": items, "unavailable_count": len(s.items) - len(available),
            **day_totals([amount_nutrients(snapshot, i["amount_g"]) for i, snapshot in snapshots])}


@router.get("/meal-sets")
async def list_sets(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    sets = list(await session.scalars(select(MealSet).where(MealSet.user_id == user.id).order_by(MealSet.id)))
    known = await products(session, user, {i["product_id"] for s in sets for i in s.items})
    return [await set_out(session, user, s, known) for s in sets]


class SetIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    from_day: str  # YYYY-MM-DD: the meal of that day becomes the set
    meal_type: Literal["breakfast", "lunch", "dinner", "snack"]
    snack_slot: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")

    @field_validator("name")
    @classmethod
    def strip(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("empty")
        return v.strip()


@router.post("/meal-sets")
async def create_set(body: SetIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Save a meal from the diary as a set."""
    from datetime import date, timedelta

    user = await get_or_create_user(tg, session)
    if await session.scalar(select(func.count()).where(MealSet.user_id == user.id)) >= MAX_SETS:
        raise HTTPException(409, f"Не больше {MAX_SETS} наборов — удали ненужный")
    try:
        day = date.fromisoformat(body.from_day)
    except ValueError:
        raise HTTPException(422, "Неверная дата") from None
    start = local_start(day)
    q = select(FoodLog).options(selectinload(FoodLog.product)).where(FoodLog.user_id == user.id, FoodLog.meal_type == body.meal_type,
                              FoodLog.logged_at >= start, FoodLog.logged_at < start + timedelta(days=1))
    if body.meal_type == "snack" and body.snack_slot:
        q = q.where(FoodLog.snack_slot == body.snack_slot)
    logs = list(await session.scalars(q.order_by(FoodLog.logged_at)))
    if not logs:
        raise HTTPException(404, "В этом приёме пищи пока ничего нет")
    if len(logs) > 30:
        raise HTTPException(422, "В наборе не больше 30 продуктов. Раздели этот приём пищи.")
    s = MealSet(user_id=user.id, name=body.name, items=[
        {"product_id": x.product_id, "amount_g": x.amount_g, "unit": x.unit, "qty": x.qty,
         "nutrition_snapshot": snapshot_of(x, x.product)} for x in logs])
    session.add(s)
    await session.commit()
    return await set_out(session, user, s)


@router.delete("/meal-sets/{set_id}")
async def delete_set(set_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    s = await session.get(MealSet, set_id)
    if s is None or s.user_id != user.id:
        raise HTTPException(404, "Набор не найден")
    await session.delete(s)
    await session.commit()
    return {"ok": True}


class LogSetIn(BulkFoodIn):
    meal_type: Literal["breakfast", "lunch", "dinner", "snack"]
    snack_slot: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    day: date | None = None


@router.post("/meal-sets/{set_id}/log")
async def log_set(set_id: int, body: LogSetIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Everything of the set into a meal (today or a past day); XP as for any meal (once per meal per day)."""
    from backend.api.main import entry_time

    if body.meal_type not in MEALS:
        raise HTTPException(422, "Неизвестный приём пищи")
    user = await get_or_create_user(tg, session)
    key, replay = await begin_bulk(session, user.id, f"set:{set_id}", body)
    if replay is not None:
        return replay
    s = await session.get(MealSet, set_id)
    if s is None or s.user_id != user.id:
        raise HTTPException(404, "Набор не найден")
    known = await products(session, user, {i["product_id"] for i in s.items})
    items = [i for i in s.items if i["product_id"] in known]
    if len(items) != len(s.items) or not items:
        raise HTTPException(409, "Часть продуктов недоступна. Создай новый набор, чтобы записать полный состав.")
    when, day = entry_time(body.day, body.meal_type, body.snack_slot)
    logs = [FoodLog(user_id=user.id, product_id=i["product_id"], amount_g=i["amount_g"], unit=i.get("unit"),
                    qty=i.get("qty"), meal_type=body.meal_type, nutrition_snapshot=set_snapshot(i, known[i["product_id"]]), **when) for i in items]
    session.add_all(logs)
    return await commit_bulk(session, user.id, key, logs, day, body.meal_type, "logged")


# ---- Recipes ----

class Ingredient(BaseModel):
    product_id: int
    grams: float = Field(gt=0, le=10000)


class RecipeIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    ingredients: list[Ingredient] = Field(min_length=1, max_length=40)
    cooked_g: float | None = Field(default=None, gt=0, le=30000)  # the pot weighed after cooking: water boiled off
    servings: int | None = Field(default=None, ge=1, le=50)


async def build(session: AsyncSession, user: User, body: RecipeIn) -> dict:
    """Per 100 g of the cooked dish, and the portion if it is split into servings."""
    known = await products(session, user, {i.product_id for i in body.ingredients})
    missing = [i.product_id for i in body.ingredients if i.product_id not in known]
    if missing:
        raise HTTPException(404, "Некоторых продуктов нет в каталоге")
    raw = sum(i.grams for i in body.ingredients)
    weight = body.cooked_g or raw
    if weight < raw * 0.2:
        raise HTTPException(422, "Готовое блюдо не может весить в 5 раз меньше продуктов — проверь вес")
    t = totals((known[i.product_id], i.grams) for i in body.ingredients)
    per100 = {k: round(v * 100 / weight, 1) for k, v in t.items()}
    per100["kcal"] = round(per100["kcal"])
    portion = round(weight / body.servings) if body.servings else None
    return {"name": body.name.strip(), **per100, "category": "Мой рецепт",
            "portion_g": portion, "portion_name": "порция" if portion else None}


def recipe_out(p: Product, r: Recipe, known: dict[int, Product]) -> dict:
    ings = [{**i, **({"name": known[i["product_id"]].name, **{k: getattr(known[i["product_id"]], k) for k in MACROS}}
                     if i["product_id"] in known else {"name": "—", **dict.fromkeys(MACROS, 0)})} for i in r.ingredients]
    return {**product_out(p), "ingredients": ings, "cooked_g": r.cooked_g, "servings": r.servings,
            "total_g": r.cooked_g or sum(i["grams"] for i in r.ingredients)}


@router.get("/recipes")
async def list_recipes(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    rows = (await session.execute(select(Product, Recipe).join(Recipe, Recipe.product_id == Product.id)
                                  .where(Recipe.user_id == user.id).order_by(Product.name))).all()
    known = await products(session, user, {i["product_id"] for _, r in rows for i in r.ingredients})
    return [recipe_out(p, r, known) for p, r in rows]


@router.post("/recipes")
async def create_recipe(body: RecipeIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    values = await build(session, user, body)
    p = Product(owner_user_id=user.id, **values)
    session.add(p)
    await session.flush()
    r = Recipe(product_id=p.id, user_id=user.id, ingredients=[i.model_dump() for i in body.ingredients],
               cooked_g=body.cooked_g, servings=body.servings)
    session.add(r)
    await session.commit()
    return recipe_out(p, r, await products(session, user, {i.product_id for i in body.ingredients}))


async def own_recipe(session: AsyncSession, user: User, product_id: int) -> tuple[Product, Recipe]:
    r = await session.get(Recipe, product_id)
    if r is None or r.user_id != user.id:
        raise HTTPException(404, "Рецепт не найден")
    return await session.get(Product, product_id), r


@router.put("/recipes/{product_id}")
async def update_recipe(product_id: int, body: RecipeIn, tg: dict = Depends(telegram_user),
                        session: AsyncSession = Depends(get_session)):
    """Edit the current recipe; previously logged plates retain their nutrition snapshots."""
    user = await get_or_create_user(tg, session)
    p, r = await own_recipe(session, user, product_id)
    for k, v in (await build(session, user, body)).items():
        setattr(p, k, v)
    p.search_text = _search_text({"name": p.name, "brand": p.brand})  # the column default only runs on insert
    r.ingredients, r.cooked_g, r.servings = [i.model_dump() for i in body.ingredients], body.cooked_g, body.servings
    await session.commit()
    return recipe_out(p, r, await products(session, user, {i.product_id for i in body.ingredients}))


@router.delete("/recipes/{product_id}")
async def delete_recipe(product_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """The dish goes; if it is already in the diary, it stays there as a plain product of the user."""
    user = await get_or_create_user(tg, session)
    p, r = await own_recipe(session, user, product_id)
    await session.delete(r)
    if not await session.scalar(select(FoodLog.id).where(FoodLog.product_id == p.id).limit(1)):
        await session.delete(p)
    await session.commit()
    return {"ok": True}


# ---- "What to eat": the user's own past meals that fit what is left of today's norm ----

def joined(names) -> str:
    """«Яйцо куриное, хлеб белый»: a list in a sentence; «ГОСТ», «iPhone»-like names keep their case."""
    out = []
    for k, n in enumerate(names):
        out.append(n[0].lower() + n[1:] if k and len(n) > 1 and n[1].islower() else n)
    return ", ".join(out)


async def idea_options(session: AsyncSession, meal_type: str, policy) -> list[dict]:
    from backend.core.meal_recommendation import IDEAS, allows, preference_bonus

    combos = IDEAS[meal_type]
    names = {name for combo in combos for name, _ in combo}
    found = await session.scalars(select(Product).where(
        Product.owner_user_id.is_(None), Product.brand.is_(None), Product.name.in_(names)).order_by(Product.id))
    by_name = {}
    for p in found:
        if p.name not in by_name and allows(p, policy):
            by_name[p.name] = p
    out = []
    for combo in combos:
        if any(name not in by_name for name, _ in combo):
            continue  # exact catalog form unavailable; no fabricated substitute
        pairs = [(by_name[name], grams) for name, grams in combo]
        out.append({"title": joined(p.name for p, _ in pairs), "idea": True, "source": "idea",
                    "items": [{"product_id": p.id, "name": p.name, "amount_g": g} for p, g in pairs],
                    "preference": preference_bonus(pairs, policy), **totals(pairs)})
    return out


async def meal_suggestions(session: AsyncSession, user: User, meal_type: str) -> dict:
    """Automatic meal ideas from own recent meals, sets, and exact catalog foods.
    Today's remaining targets use immutable logged nutrition; future portions use
    currently available catalog values (never infer an unlabeled ingredient)."""
    from datetime import timedelta
    from math import isfinite
    from backend.api.stats import today_targets
    from backend.core.meal_recommendation import constraints, allows, rank, preference_bonus
    from backend.database.models import MealPreferences, Profile, SavedMealPlan

    meal_type = meal_type if meal_type in MEALS else "dinner"
    profile = await session.get(Profile, user.id)
    t = await today_targets(session, user, profile)
    out = {"meal_type": meal_type, "kcal_left": 0, "protein_left": 0,
           "fat_left": 0, "carbs_left": 0, "options": [], "status": "profile_required",
           "restrictions_active": False,
           "note": "Сначала заполни анкету, чтобы рассчитать ориентиры для идей блюд."}
    if not t:
        return out
    today = clock.today()
    from backend.core.nutrition import OLD_GOALS
    if today.year - profile.birth_year < 18 or (OLD_GOALS.get(profile.goal, profile.goal) in ("weight_loss", "fat_loss")
            and profile.weight_kg / (profile.height_cm / 100) ** 2 < 18.5):
        out.update(status="profile_guard", note="Автоматический подбор порций для этой цели недоступен. Обсуди питание со специалистом.")
        return out
    # Most recent questionnaire preferences; old plan answers are used only
    # if preferences are not yet present. Profile-declared allergies are independent.
    prefs = await session.get(MealPreferences, user.id)
    saved = await session.get(SavedMealPlan, user.id) if prefs is None else None
    p = saved.payload.get("input", {}) if saved else {}
    policy = constraints(
        allergies=(prefs.allergies if prefs else p.get("allergies", "")) if user.health_consent_at else "",
        profile_allergies=(profile.allergies or []) if user.health_consent_at else [],
        disliked=prefs.disliked if prefs else p.get("disliked", ""),
        liked=prefs.liked if prefs else p.get("liked", ""),
        dietary=prefs.dietary_type if prefs else p.get("dietary", "omnivore"),
        liked_recipe_ids=(prefs.liked_recipe_ids or []) if prefs else (p.get("likedRecipeIds") or []),
        disliked_recipe_ids=(prefs.disliked_recipe_ids or []) if prefs else (p.get("dislikedRecipeIds") or []),
    )
    out["restrictions_active"] = policy.restricted
    targets = {"kcal": t["calories"], "protein_g": t["protein"], "fat_g": t["fat"], "carbs_g": t["carbs"]}
    if not all(isfinite(v) and v >= 0 for v in targets.values()) or targets["kcal"] <= 0:
        return out
    logs = list(await session.execute(
        select(FoodLog, Product).join(Product, Product.id == FoodLog.product_id)
        .where(FoodLog.user_id == user.id, FoodLog.logged_at >= local_start(today - timedelta(days=30)),
               FoodLog.logged_at < local_start(today + timedelta(days=1)),
               Product.owner_user_id.is_(None) | (Product.owner_user_id == user.id)).order_by(FoodLog.logged_at, FoodLog.id)))
    eaten = dict.fromkeys(MACROS, 0.)
    meals: dict[tuple, list] = {}
    for log, product in logs:
        day = log.logged_at.astimezone(clock.tz()).date()
        if day == today:
            try:
                values = amount_nutrients(snapshot_of(log, product), log.amount_g)
                if not all(isfinite(v) and v >= 0 for v in values.values()):
                    raise ValueError
            except (KeyError, TypeError, ValueError, OverflowError):
                out.update(status="incomplete_diary", note="В сегодняшнем дневнике не хватает корректных данных КБЖУ. Автоматическое предложение недоступно.")
                return out
            for k in MACROS:
                eaten[k] += values[k]
        else:
            meals.setdefault((day, log.meal_type, log.snack_slot), []).append((log, product))
    left = {k: targets[k] - eaten[k] for k in MACROS}
    out.update(kcal_left=round(left["kcal"]), protein_left=round(max(left["protein_g"], 0)),
               fat_left=round(max(left["fat_g"], 0)), carbs_left=round(max(left["carbs_g"], 0)))
    if policy.unresolved:
        out.update(status="unresolved_restrictions",
                   note="Не все ограничения распознаны. Уточни их в анкете рациона — пока не буду подбирать блюда автоматически.")
        return out
    if left["kcal"] < 150:
        out.update(status="little_recorded_remaining",
                   note="По записям осталось мало калорий. Это не запрет на еду: ориентир и дневник могут быть неточными. Если голодно, выбери подходящую еду самостоятельно.")
        return out

    candidates = []
    same_keys = {}
    for (_, slot, _), items in meals.items():
        if slot == meal_type:
            key = frozenset(p.id for _, p in items)
            same_keys[key] = same_keys.get(key, 0) + 1
    for (day, slot, _), items in reversed(list(meals.items())):
        if slot != meal_type and (slot == "snack" or meal_type == "snack"):
            continue
        if len(items) > 30 or not all(allows(p, policy) and isfinite(log.amount_g) and 0 < log.amount_g <= 5000 for log, p in items):
            continue
        pairs = [(p, log.amount_g) for log, p in items]
        key = frozenset(p.id for _, p in items)
        candidates.append({
            "title": joined(p.name for _, p in items[:3]) + ("…" if len(items) > 3 else ""),
            "items": [{"product_id": p.id, "name": p.name, "amount_g": log.amount_g, **counted_for_current_product(log, p)} for log, p in items],
            "source": "history", "familiarity": (0.24 + min(.20, same_keys.get(key, 0) * .07)) if slot == meal_type else .05,
            "preference": preference_bonus(pairs, policy), **totals(pairs),
        })
    for s in await session.scalars(select(MealSet).where(MealSet.user_id == user.id).order_by(MealSet.id)):
        known = await products(session, user, {i["product_id"] for i in s.items})
        if len(known) < len({i["product_id"] for i in s.items}) or not all(allows(p, policy) for p in known.values()):
            continue
        items = []
        for i in s.items:
            product = known[i["product_id"]]
            if not isfinite(i["amount_g"]) or not 0 < i["amount_g"] <= 5000:
                items = []
                break
            unit, qty = i.get("unit"), i.get("qty")
            try:
                validate_counted(product_out(product), i["amount_g"], unit, qty)
            except HTTPException:
                unit, qty = None, None
            items.append({"product_id": product.id, "name": product.name, "amount_g": i["amount_g"], "unit": unit, "qty": qty})
        if items:
            pairs = [(known[i["product_id"]], i["amount_g"]) for i in items]
            candidates.append({"title": f"☆ {s.name}", "items": items, "source": "saved_set", "familiarity": .12,
                               "preference": preference_bonus(pairs, policy), **totals(pairs)})
    candidates += await idea_options(session, meal_type, policy)
    selected = (prefs.selected_meals or []) if prefs else (p.get("selectedMeals") or [])
    fit = rank(candidates, targets, eaten, meal_type, selected=selected)
    out["options"] = [
        {**{k: c[k] for k in ("title", "items", *MACROS, "source")}, "idea": c.get("idea", False)}
        for c in fit
    ]
    if not fit:
        out.update(status="no_compatible",
                   note="Не нашёл проверяемый по базе вариант под записанный остаток и ограничения. Можно выбрать и записать еду самостоятельно; ограничения автоматически не ослабляю.")
    else:
        note = "Идеи по записанному остатку, не подтверждение полноты дневника. Состав, наличие и цены не проверяются онлайн."
        if policy.allergy or policy.restricted:
            note += " Проверяй состав и следы аллергенов на упаковке; отсутствие в справочнике не гарантирует безопасность."
        out.update(status="ok", note=note)
    return out


@router.get("/suggest/meal")
async def suggest_meal(meal_type: str = "dinner", tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    return await meal_suggestions(session, await get_or_create_user(tg, session), meal_type)


class BatchItem(BaseModel):
    product_id: int
    amount_g: float = Field(gt=0, le=5000)
    unit: str | None = Field(default=None, max_length=12)
    qty: float | None = Field(default=None, gt=0, le=5000)


class BatchIn(BulkFoodIn):
    meal_type: str
    snack_slot: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    items: list[BatchItem] = Field(min_length=1, max_length=30)
    day: date | None = None


@router.post("/food-logs/batch")
async def log_batch(body: BatchIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Several products into one meal at once (a suggested meal)."""
    from backend.api.main import entry_time

    if body.meal_type not in MEALS:
        raise HTTPException(422, "Неизвестный приём пищи")
    user = await get_or_create_user(tg, session)
    key, replay = await begin_bulk(session, user.id, "batch", body)
    if replay is not None:
        return replay
    items = [(i.product_id, i.amount_g, i.unit, i.qty) for i in body.items]
    known = await products(session, user, {pid for pid, *_ in items})
    if any(pid not in known for pid, *_ in items):
        raise HTTPException(404, "Продукт не найден")
    for pid, grams, unit, qty in items:
        validate_counted(product_out(known[pid]), grams, unit, qty)
    when, day = entry_time(body.day, body.meal_type, body.snack_slot)
    logs = [FoodLog(user_id=user.id, product_id=pid, amount_g=g, unit=u, qty=q,
                    nutrition_snapshot=snapshot_product(known[pid]), meal_type=body.meal_type, **when) for pid, g, u, q in items]
    session.add_all(logs)
    return await commit_bulk(session, user.id, key, logs, day, body.meal_type, "logged", legacy_ids=True)  # ids: "Отменить" deletes them


@router.delete("/food-logs/bulk-by-request/{client_request_id}")
async def cancel_food_bulk(client_request_id: UUID, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    return await cancel_bulk(session, user.id, str(client_request_id))


# ---- "Как обычно": the meal the user eats again and again, logged in one tap from Home ----

USUAL_DAYS = 28


def usual_of(days: list[list]) -> list | None:
    """days: [(log, product), ...] of one meal type per past day, newest first. The same set of products on 2+ days,
    else the products eaten on at least half of the days (3+ days). Amounts from the latest time."""
    keys = [frozenset(p.id for _, p in d) for d in days]
    repeated = next((d for d, k in zip(days, keys) if keys.count(k) >= 2), None)
    if repeated:
        return repeated
    seen: dict[int, list] = {}
    for d in days:
        for pid in {p.id for _, p in d}:
            seen.setdefault(pid, []).append(next(x for x in d if x[1].id == pid))
    often = [rows[0] for rows in seen.values() if len(rows) >= 3 and len(rows) * 2 >= len(days)]
    return often or None


@router.get("/usual")
async def usual_meal(meal_type: str, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """The usual breakfast / lunch / dinner — offered on Home while that meal is still empty today."""
    if meal_type not in MEALS:
        raise HTTPException(422, "Неизвестный приём пищи")
    return await usual_for(session, await get_or_create_user(tg, session), meal_type)


async def usual_for(session: AsyncSession, user: User, meal_type: str) -> dict | None:
    """Shared with the bot ("↻ Как обычно" under a meal reminder)."""
    from datetime import timedelta

    today = clock.today()
    rows = await session.execute(
        select(FoodLog, Product).join(Product, Product.id == FoodLog.product_id)
        .where(FoodLog.user_id == user.id, FoodLog.meal_type == meal_type, FoodLog.logged_at >= local_start(today - timedelta(days=USUAL_DAYS)))
        .order_by(FoodLog.logged_at.desc()))
    by_day: dict = {}
    for log, p in rows:
        by_day.setdefault(log.logged_at.astimezone(clock.tz()).date(), []).append((log, p))
    if today in by_day:
        return None  # already eaten today
    items = usual_of(list(by_day.values()))
    if not items:
        return None
    items = sorted(items, key=lambda x: x[0].logged_at)
    return {"meal_type": meal_type, "title": ", ".join(p.name for _, p in items[:3]) + ("…" if len(items) > 3 else ""),
            "items": [{"product_id": p.id, "name": p.name, "amount_g": log.amount_g, **counted_for_current_product(log, p)} for log, p in items],
            **totals((p, log.amount_g) for log, p in items)}


async def protein_picks(session: AsyncSession, user: User, kcal_left: float, n: int = 3) -> list[dict]:
    """Protein-rich foods from the user's own diary (eaten 2+ times in 30 days), in their usual portion: what they'd
    really eat to close a protein gap. The most protein per kcal first, each within what's left of the day's calories."""
    from datetime import timedelta
    from statistics import median

    rows = await session.execute(
        select(FoodLog.product_id, FoodLog.amount_g, Product).join(Product, Product.id == FoodLog.product_id)
        .where(FoodLog.user_id == user.id, FoodLog.logged_at >= local_start(clock.today() - timedelta(days=30))))
    seen: dict[int, tuple[Product, list[float]]] = {}
    for pid, grams, p in rows:
        seen.setdefault(pid, (p, []))[1].append(grams)
    picks = []
    for p, grams in seen.values():
        g = round(median(grams) / 10) * 10 or 10
        protein, kcal = p.protein_g * g / 100, p.kcal * g / 100
        if len(grams) >= 2 and protein >= 12 and p.protein_g * 4 >= 0.3 * p.kcal and kcal <= max(kcal_left, 0) + 50:
            picks.append({"product_id": p.id, "name": p.name, "amount_g": g, "protein": round(protein), "kcal": round(kcal)})
    return sorted(picks, key=lambda x: -x["protein"] / max(x["kcal"], 1))[:n]
