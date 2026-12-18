"""The client's extended questionnaire for a coach: sports history, health restrictions, analyses, lifestyle, goals.
The client fills it in the app; a PDF goes to their chat (to forward) or, if they share it, to the coach's chat.
It is health data: it needs the separate health consent (like allergies), is erased when that is withdrawn, and a coach
sees it only when the client ticked «Показать тренеру»."""
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from backend.api.coach import client_of
from backend.api.deps import get_or_create_user, telegram_user
from backend.database.db import AsyncSession, get_session
from backend.database.models import ClientIntake, Outbox, User

router = APIRouter(prefix="/api")

CONDITIONS = {"heart": "сердце и сосуды", "pressure": "давление", "diabetes": "диабет или сахар", "thyroid": "щитовидная железа", "asthma": "астма и лёгкие",
              "joints": "суставы", "spine": "позвоночник", "gi": "желудок и кишечник", "kidney": "почки", "other": "другое"}
BREAK = {"never": "никогда не занимался(ась) регулярно", "now": "занимаюсь сейчас", "m1": "перерыв до месяца", "m6": "перерыв 1–6 месяцев",
         "y1": "перерыв 6–12 месяцев", "y1p": "перерыв больше года"}
PLACE = {"gym": "зал", "home": "дома", "outdoor": "улица", "mixed": "по-разному"}
DOCTOR = {"yes": "да, врач разрешил", "no": "нет, не обращался(ась)", "unknown": "не знаю"}
WORK = {"sedentary": "сидячая", "mixed": "смешанная", "active": "на ногах или физическая"}
SMOKING = {"no": "не курю", "yes": "курю", "quit": "бросил(а)"}
ALCOHOL = {"no": "не пью", "rare": "редко", "regular": "регулярно"}


class Sport(BaseModel):
    sport: str = Field(max_length=60)
    period: str = Field("", max_length=30)  # "2015–2019", "школа"
    note: str = Field("", max_length=120)  # level, rank, injuries from it


class Analysis(BaseModel):
    name: str = Field(max_length=60)
    value: str = Field("", max_length=40)  # "5,4 ммоль/л": units vary, so it stays text
    date: str = Field("", max_length=20)


class Intake(BaseModel):
    sports: list[Sport] = Field(default_factory=list, max_length=8)
    break_since: Literal["never", "now", "m1", "m6", "y1", "y1p"] | None = None
    per_week: int | None = Field(None, ge=0, le=14)
    place: Literal["gym", "home", "outdoor", "mixed"] | None = None
    equipment: str = Field("", max_length=200)
    goals: str = Field("", max_length=600)  # what they want, deadlines, an event
    conditions: list[Literal["heart", "pressure", "diabetes", "thyroid", "asthma", "joints", "spine", "gi", "kidney", "other"]] = Field(default_factory=list, max_length=10)
    injuries: str = Field("", max_length=600)  # injuries and operations
    meds: str = Field("", max_length=400)
    contraindications: str = Field("", max_length=600)  # what the doctor forbade or what hurts
    doctor_ok: Literal["yes", "no", "unknown"] | None = None
    analyses: list[Analysis] = Field(default_factory=list, max_length=20)
    analyses_note: str = Field("", max_length=600)
    work: Literal["sedentary", "mixed", "active"] | None = None
    sleep_hours: float | None = Field(None, ge=2, le=14)
    smoking: Literal["no", "yes", "quit"] | None = None
    alcohol: Literal["no", "rare", "regular"] | None = None
    diet: str = Field("", max_length=400)  # food restrictions and habits
    share_with_coach: bool = False


async def need_consent(user: User) -> None:
    if not user.health_consent_at:
        raise HTTPException(403, "Нужно согласие на данные о здоровье: включи его в профиле, в разделе «Приватность»")


@router.get("/intake")
async def get_intake(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    row = await session.get(ClientIntake, user.id) if user.health_consent_at else None
    return {"health_consent": user.health_consent_at is not None, "data": row.data if row else None,
            "updated_at": row.updated_at.isoformat() if row and row.updated_at else None}


@router.put("/intake")
async def put_intake(body: Intake, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    await need_consent(user)
    data = body.model_dump()
    data["sports"] = [x for x in data["sports"] if x["sport"].strip()]
    data["analyses"] = [x for x in data["analyses"] if x["name"].strip()]
    row = await session.get(ClientIntake, user.id)
    if row:
        row.data, row.share_with_coach = data, body.share_with_coach
    else:
        session.add(ClientIntake(user_id=user.id, data=data, share_with_coach=body.share_with_coach))
    await session.commit()
    return {"ok": True}


async def order_pdf(session: AsyncSession, to_telegram_id: int, client: User) -> None:
    recent = await session.scalar(select(func.count()).where(
        Outbox.telegram_id == to_telegram_id, Outbox.kind == "intake", Outbox.created_at > func.now() - timedelta(minutes=1)))
    if recent:
        raise HTTPException(429, "Анкета уже готовится: загляни в чат с ботом")
    session.add(Outbox(telegram_id=to_telegram_id, kind="intake", text="", user_id=client.id))
    await session.commit()


@router.post("/intake/pdf")
async def my_pdf(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """The questionnaire as a PDF in the client's own chat, to forward or print."""
    user = await get_or_create_user(tg, session)
    await need_consent(user)
    if not await session.get(ClientIntake, user.id):
        raise HTTPException(409, "Сначала заполни и сохрани анкету")
    await order_pdf(session, user.telegram_id, user)
    return {"ok": True}


@router.post("/coach/clients/{client_id}/intake/pdf")
async def client_pdf(client_id: int, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """The client's questionnaire to the coach's chat, only if the client shared it."""
    coach = await get_or_create_user(tg, session)
    client = await client_of(session, coach, client_id)
    row = await session.get(ClientIntake, client.id) if client.health_consent_at else None
    if not row or not row.share_with_coach:
        raise HTTPException(404, "Клиент не показал тебе анкету")
    await order_pdf(session, coach.telegram_id, client)
    return {"ok": True}
