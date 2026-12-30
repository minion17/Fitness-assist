"""The shop: XP buys a streak freeze and name styles. What is spent only lowers what is left to spend, never the level or a rating."""
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from backend.api.daily import MAX_FREEZES
from backend.api.deps import get_or_create_user, telegram_user
from backend.database import economy as economy_v2
from backend.core import clock
from backend.core.gamification import FREEZE_EVERY_DAYS, FREEZE_PRICE, RULES, STYLES, level_progress
from backend.database.db import AsyncSession, get_session
from backend.database.models import Purchase, User

router = APIRouter(prefix="/api/shop")
EARN = (("workout_completed", "Тренировка, до 6 в неделю"), ("daily_nutrition_goal", "День в норме калорий"), ("meal_logged", "Приём пищи, до 4 в день"),
        ("water_goal", "Норма воды"), ("daily_habits_goal", "Все привычки за день"), ("personal_record", "Личный рекорд, до 5 в неделю"), ("body_measurement", "Замер, до 3 в неделю"),
        ("streak_week", "Каждые 7 дней серии"), ("quest_80", "Самое сложное задание недели"), ("achievement", "Достижение"))


def available(user: User) -> int:
    """Can be below zero for a moment: XP taken back for a deleted record may already be spent."""
    return max(0, user.xp - user.xp_spent)


async def state(session: AsyncSession, user: User) -> dict:
    rows = list(await session.scalars(select(Purchase).where(Purchase.user_id == user.id).order_by(Purchase.id)))
    level, left = level_progress(user.xp)["level"], available(user)
    last = max((p.bought_at for p in rows if p.code == "freeze"), default=None)
    wait = 0 if last is None else (last + timedelta(days=FREEZE_EVERY_DAYS) - clock.now()).total_seconds()
    days = max(1, -int(-wait // 86400))
    why = (f"Уже есть {user.streak_freezes} из {MAX_FREEZES}" if user.streak_freezes >= MAX_FREEZES
           else f"Следующую можно купить через {days} дн." if wait > 0 else None)
    bought = {p.code for p in rows}
    return {"available": left, "earned": user.xp, "level": level, "worn": user.name_style,
            "freeze": {"price": FREEZE_PRICE, "have": user.streak_freezes, "max": MAX_FREEZES, "blocked": why},
            "styles": [{"code": code, "title": title, "price": price, "level": need, "owned": code in bought or level >= need}
                       for code, (title, price, need) in STYLES.items()],
            "earn": [{"title": title, "xp": RULES[rule]} for rule, title in EARN]}


@router.get("")
async def shop(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user=await get_or_create_user(tg,session)
    if await economy_v2.managed(session,user.id):raise HTTPException(409,"Используй новый магазин")
    return await state(session,user)


class ItemIn(BaseModel):
    code: str | None = None


@router.post("/buy")
async def buy(body: ItemIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """The user's row is locked: two taps at once can't spend the same XP. A second tap finds the thing owned or the freeze on hold."""
    user = await get_or_create_user(tg, session)
    await economy_v2.lock_if_managed(session,user.id)
    if await economy_v2.managed(session,user.id):raise HTTPException(409,"Используй новый магазин")
    await session.refresh(user, with_for_update=True)
    now = await state(session, user)
    style = next((s for s in now["styles"] if s["code"] == body.code), None)
    if body.code == "freeze":
        price = FREEZE_PRICE
        if now["freeze"]["blocked"]:
            raise HTTPException(409, now["freeze"]["blocked"])
    elif style is None:
        raise HTTPException(404, "Такого товара нет")
    elif style["owned"]:
        raise HTTPException(409, "Это у тебя уже есть")
    else:
        price = style["price"]
    if now["available"] < price:
        raise HTTPException(409, f"Не хватает {price - now['available']} XP")
    session.add(Purchase(user_id=user.id, code=body.code, price=price))
    user.xp_spent += price
    if style:
        user.name_style = body.code  # bought to be worn
    else:
        user.streak_freezes += 1
    await session.commit()
    return await state(session, user)


@router.post("/wear")
async def wear(body: ItemIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Put a style on; null takes it off."""
    user = await get_or_create_user(tg, session)
    await economy_v2.lock_if_managed(session,user.id)
    if await economy_v2.managed(session,user.id):raise HTTPException(409,"Используй новый магазин")
    now = await state(session, user)
    if body.code is not None and not any(s["code"] == body.code and s["owned"] for s in now["styles"]):
        raise HTTPException(409, "Сначала получи этот стиль")
    user.name_style = body.code
    await session.commit()
    return {**now, "worn": body.code}
