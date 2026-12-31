"""Your data and your voice: a full export of the diary (CSV in a zip, sent by the bot) and a way to write to the team
(ideas, bugs, a product with wrong numbers). Competitors' reviews complain about both: no export, unreachable support."""
import csv
import io
import json
import zipfile
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from backend.api.daily import SLEEP
from backend.api.deps import authenticated_telegram_user, get_or_create_user, telegram_user
from backend.core import alerts, clock
from backend.database.db import AsyncSession, get_session
from backend.database.models import (
    ActivitySession, BodyMeasurement, DailyCheckin, Exercise, Feedback, FoodLog, ClientIntake, ConsentEvent, Habit, HabitCheck, HealthDiaryRecord, Outbox, Profile, Product, User, WaterIntake, WorkoutLog, WorkoutSet,
)

router = APIRouter(prefix="/api")
MEALS_RU = {"breakfast": "завтрак", "lunch": "обед", "dinner": "ужин", "snack": "перекус"}


CONSENT_RU = {"terms": "соглашение", "main": "обработка данных", "health": "здоровье", "ai": "сервис ИИ", "supplements": "БАДы в чате"}


def _csv(head: list[str], rows: list[list]) -> bytes:
    out = io.StringIO()
    w = csv.writer(out, delimiter=";")  # ";" opens in Russian Excel without an import wizard
    w.writerow(head)
    w.writerows(rows)
    return ("﻿" + out.getvalue()).encode("utf-8")  # BOM: Excel reads it as UTF-8


async def build_export(session: AsyncSession, user: User) -> bytes:
    """All of the user's records as CSV files in one zip. Times in the user's zone (call with it set)."""
    r1 = lambda x: round(x, 1)  # noqa: E731
    food = list(await session.scalars(select(FoodLog).options(selectinload(FoodLog.product))
                                      .where(FoodLog.user_id == user.id).order_by(FoodLog.logged_at)))
    from backend.database.food_history import snapshot_of, amount_nutrients
    food_rows = []
    for f in food:
        snap = snapshot_of(f, f.product)
        n = amount_nutrients(snap, f.amount_g)
        food_rows.append([clock.local(f.logged_at).strftime("%Y-%m-%d %H:%M"),
                          MEALS_RU.get(f.meal_type, f.meal_type), snap["name"], snap["brand"] or "",
                          r1(f.amount_g), *(r1(n[k]) for k in ("kcal", "protein_g", "fat_g", "carbs_g"))])
    body = list(await session.scalars(select(BodyMeasurement).where(BodyMeasurement.user_id == user.id).order_by(BodyMeasurement.measured_on)))
    body_rows = [[m.measured_on.isoformat(), m.weight_kg or "", m.waist_cm or "", m.chest_cm or "", m.hips_cm or "", m.body_fat_pct or ""] for m in body]
    water = list(await session.scalars(select(WaterIntake).where(WaterIntake.user_id == user.id).order_by(WaterIntake.day)))
    sets = (await session.execute(
        select(WorkoutLog, WorkoutSet, Exercise.name).join(WorkoutSet, WorkoutSet.workout_log_id == WorkoutLog.id)
        .join(Exercise, Exercise.id == WorkoutSet.exercise_id).where(WorkoutLog.user_id == user.id)
        .order_by(WorkoutLog.started_at, WorkoutSet.id))).all()
    set_rows = [[clock.local(w.started_at).strftime("%Y-%m-%d %H:%M"), w.title, name, s.set_number, s.reps or "",
                 s.duration_seconds or "", s.weight_kg] for w, s, name in sets]
    activity = list(await session.scalars(select(ActivitySession).where(ActivitySession.user_id == user.id)
                                          .order_by(ActivitySession.started_at, ActivitySession.id)))
    diary = await session.get(HealthDiaryRecord, user.id)
    nights = list(await session.scalars(select(DailyCheckin).where(DailyCheckin.user_id == user.id).order_by(DailyCheckin.day)))
    profile, intake = await session.get(Profile, user.id), await session.get(ClientIntake, user.id)
    consents = list(await session.scalars(select(ConsentEvent).where(ConsentEvent.user_id == user.id).order_by(ConsentEvent.id)))
    habits = (await session.execute(select(HabitCheck.day, Habit.title).join(Habit, Habit.id == HabitCheck.habit_id)
                                    .where(HabitCheck.user_id == user.id).order_by(HabitCheck.day))).all()
    from backend.database import economy as economy_v2
    a=await session.get(economy_v2.RewardAccount,user.id)
    ledger=list(await session.scalars(select(economy_v2.RewardLedger).where(economy_v2.RewardLedger.user_id==user.id).order_by(economy_v2.RewardLedger.id))) if a else []
    from backend.database import academy
    learning=await academy.export_rows(session,user.id)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        if any(learning.values()):
            z.writestr("академия.json", json.dumps(learning, ensure_ascii=False, indent=1, default=str))
        if a:
            z.writestr("экономика.csv",_csv(["Дата","Основание","Валюта","Изменение","Версия"],[[l.day.isoformat(),l.key,l.currency,l.delta,l.revision] for l in ledger]))
        z.writestr("питание.csv", _csv(["Время", "Приём", "Продукт", "Бренд", "Граммы", "Ккал", "Белки", "Жиры", "Углеводы"], food_rows))
        z.writestr("вес_и_замеры.csv", _csv(["Дата", "Вес, кг", "Талия, см", "Грудь, см", "Бёдра, см", "% жира"], body_rows))
        z.writestr("вода.csv", _csv(["Дата", "Мл"], [[w.day.isoformat(), w.ml] for w in water]))
        z.writestr("тренировки.csv", _csv(["Начало", "Тренировка", "Упражнение", "Подход", "Повторы", "Секунды", "Вес, кг"], set_rows))
        if activity:
            z.writestr("активность.csv", _csv(
                ["Начало", "Конец", "Тип", "Упражнение", "Секунды", "Расстояние, км", "Усилие RPE", "Код варианта",
                 "Вес для расчёта, кг", "Возраст для расчёта", "Метод оценки", "Всего ккал", "Активные ккал"],
                [[clock.local(a.started_at).isoformat(), clock.local(a.ended_at).isoformat(), a.session_type, a.activity_id,
                  a.duration_seconds, a.distance_km, a.rpe, a.variant_code, a.weight_kg, a.age, a.energy_method,
                  a.gross_kcal, a.active_kcal] for a in activity]))
        # the rest a person may ask the operator for (152-ФЗ ст. 14): the questionnaires and the consents
        if profile:
            z.writestr("анкета.json", json.dumps({c.key: getattr(profile, c.key) for c in Profile.__table__.columns if c.key != "user_id"}, ensure_ascii=False, indent=1, default=str))
        if intake:
            z.writestr("анкета_для_тренера.json", json.dumps(intake.data, ensure_ascii=False, indent=1))
        z.writestr("привычки.csv", _csv(["Дата", "Привычка"], [[d.isoformat(), t] for d, t in habits]))
        z.writestr("согласия.csv", _csv(["Когда", "Согласие", "Дано", "Редакция"], [[clock.local(c.at).strftime("%Y-%m-%d %H:%M"), CONSENT_RU.get(c.kind, c.kind), "да" if c.granted else "отозвано", c.version] for c in consents]))
        z.writestr("сон.csv", _csv(["Дата", "Сон", "Качество 1–3", "Энергия 1–3"], [[c.day.isoformat(), SLEEP.get(c.sleep, ""), c.quality or "", c.energy or ""] for c in nights]))
        if diary and diary.supplements:
            z.writestr("бады.csv", _csv(["Дата", "Когда", "Название", "Доза"], [[i["day"], i["slot"], i["name"], i["dose"]] for i in diary.intakes]))
    return buf.getvalue()


@router.post("/export")
async def order_export(tg: dict = Depends(authenticated_telegram_user), session: AsyncSession = Depends(get_session)):
    """The bot builds the file and sends it to the chat (a Mini App can't save files on every phone)."""
    user = await get_or_create_user(tg, session)
    recent = await session.scalar(select(func.count()).where(
        Outbox.telegram_id == user.telegram_id, Outbox.kind == "export", Outbox.created_at > func.now() - timedelta(minutes=2)))
    if recent:
        raise HTTPException(429, "Файл уже готовится — загляни в чат с ботом")
    session.add(Outbox(telegram_id=user.telegram_id, kind="export", text="", user_id=user.id))
    await session.commit()
    return {"ok": True}


class FeedbackIn(BaseModel):
    kind: str = Field(pattern="^(idea|bug|product)$")
    text: str = Field(min_length=3, max_length=2000)
    product_id: int | None = None


KIND_RU = {"idea": "💡 Идея", "bug": "🐞 Ошибка", "product": "🥫 Неверный продукт"}
DAILY_LIMIT = 10


@router.post("/feedback")
async def send_feedback(body: FeedbackIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    today = await session.scalar(select(func.count()).where(Feedback.user_id == user.id, Feedback.created_at > func.now() - timedelta(days=1)))
    if today >= DAILY_LIMIT:
        raise HTTPException(429, "Сегодня ты уже много написал — спасибо! Продолжим завтра")
    product = await session.get(Product, body.product_id) if body.product_id else None
    session.add(Feedback(user_id=user.id, kind=body.kind, text=body.text.strip(), product_id=product.id if product else None))
    who = f"@{user.username}" if user.username else (user.first_name or f"id {user.telegram_id}")
    about = f"\nПродукт: {product.name}{f' ({product.brand})' if product.brand else ''} · id {product.id}" if product else ""
    for admin in alerts.admin_ids():  # the team sees it in the chat at once
        session.add(Outbox(telegram_id=admin, kind="alert", text=f"{KIND_RU[body.kind]} от {who}{about}\n\n{body.text.strip()}"[:3500]))
    await session.commit()
    return {"ok": True}
