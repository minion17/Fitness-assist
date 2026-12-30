"""Personal sleep history. Detailed diary is currently restricted to isolated local developer accounts."""
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, AwareDatetime, model_validator
from sqlalchemy import Date, DateTime, ForeignKey, Integer, Boolean, String, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Mapped, mapped_column

from backend.api.deps import get_or_create_user, telegram_user
from backend.api.daily import write_checkin
from backend.database import economy as economy_v2
from backend.core import clock
from backend.core.config import settings
from backend.database.db import Base, AsyncSession, get_session
from backend.database.models import DailyCheckin

router = APIRouter(prefix='/api/sleep')


class SleepDiary(Base):
    __tablename__ = 'sleep_diaries'
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    wake_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    latency_min: Mapped[int | None] = mapped_column(Integer)
    wake_count: Mapped[int | None] = mapped_column(Integer)
    awake_min: Mapped[int | None] = mapped_column(Integer)
    nap_min: Mapped[int | None] = mapped_column(Integer)
    late_caffeine: Mapped[bool | None] = mapped_column(Boolean)
    alcohol: Mapped[bool | None] = mapped_column(Boolean)
    notes: Mapped[str | None] = mapped_column(String(300))


def minutes_between(at: datetime, wake: datetime) -> int:
    return round((wake.astimezone(timezone.utc) - at.astimezone(timezone.utc)).total_seconds() / 60)


def estimated_minutes(at: datetime, wake: datetime, latency: int | None, awake: int | None) -> int | None:
    if latency is None or awake is None:
        return None
    return minutes_between(at, wake) - latency - awake


def sleep_band(minutes: int) -> int:
    return 1 if minutes < 360 else 2 if minutes < 420 else 3 if minutes < 480 else 4


class DiaryIn(BaseModel):
    attempt_at: AwareDatetime
    wake_at: AwareDatetime
    latency_min: int | None = Field(None, ge=0, le=960)
    wake_count: int | None = Field(None, ge=0, le=100)
    awake_min: int | None = Field(None, ge=0, le=960)
    nap_min: int | None = Field(None, ge=0, le=720)
    late_caffeine: bool | None = None
    alcohol: bool | None = None
    notes: str | None = Field(None, max_length=300)
    quality: int | None = Field(None, ge=1, le=3)
    energy: int | None = Field(None, ge=1, le=3)

    @model_validator(mode='after')
    def check_times(self):
        window = minutes_between(self.attempt_at, self.wake_at)
        if not 1 <= window <= 24 * 60:
            raise ValueError('Пробуждение должно быть после попытки уснуть, в пределах 24 часов')
        if self.wake_count == 0:
            if self.awake_min not in (None, 0):
                raise ValueError('Без пробуждений время бодрствования должно быть 0')
            self.awake_min = 0
        if self.wake_count is not None and self.wake_count > 0 and self.awake_min == 0:
            raise ValueError('Укажи время бодрствования или оставь его неизвестным')
        if (self.latency_min or 0) + (self.awake_min or 0) > window:
            raise ValueError('Время засыпания и пробуждений превышает интервал')
        return self


def detail_out(d: SleepDiary | None):
    if d is None:
        return None
    out = {k: getattr(d, k) for k in ('attempt_at', 'wake_at', 'latency_min', 'wake_count', 'awake_min', 'nap_min', 'late_caffeine', 'alcohol', 'notes')}
    out['duration_min'] = estimated_minutes(d.attempt_at, d.wake_at, d.latency_min, d.awake_min)
    return out


def detailed_enabled(user) -> bool:
    return settings.dev_auth and -1000 <= user.telegram_id <= -1


@router.get('/history')
async def history(days: int = Query(default=30, ge=1, le=90), tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    today = clock.today()
    since = today - timedelta(days=days-1)
    quick = {x.day: x for x in await session.scalars(select(DailyCheckin).where(DailyCheckin.user_id == user.id, DailyCheckin.day.between(since, today)))}
    detailed = detailed_enabled(user)
    diary = {x.day: x for x in await session.scalars(select(SleepDiary).where(SleepDiary.user_id == user.id, SleepDiary.day.between(since, today)))} if detailed else {}
    return {'detailed_enabled': detailed, 'days': [{'date': d.isoformat(), 'sleep': q.sleep if q else None, 'quality': q.quality if q else None, 'energy': q.energy if q else None, 'detail': detail_out(diary.get(d))} for d in (since + timedelta(days=i) for i in range(days)) for q in [quick.get(d)]]}


@router.post('/diary')
async def save_diary(body: DiaryIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    if not detailed_enabled(user):
        raise HTTPException(404, 'Дневник пока доступен только в локальной тестовой версии')
    day = clock.local(body.wake_at).date()
    if body.wake_at > clock.now() + timedelta(minutes=1) or not clock.today() - timedelta(days=89) <= day <= clock.today():
        raise HTTPException(422, 'Дата пробуждения должна быть в пределах последних 90 дней, не в будущем')
    await economy_v2.lock_if_managed(session,user.id)
    fields = body.model_dump(exclude={'quality', 'energy'})
    await session.execute(insert(SleepDiary).values(user_id=user.id, day=day, **fields).on_conflict_do_update(index_elements=['user_id', 'day'], set_=fields))
    mins = estimated_minutes(body.attempt_at, body.wake_at, body.latency_min, body.awake_min)
    quick = {k: v for k, v in {'sleep': sleep_band(mins) if mins is not None else None, 'quality': body.quality, 'energy': body.energy}.items() if v is not None}
    await write_checkin(session, user, day, quick, detailed=True)
    await session.commit()
    return {'date': day.isoformat(), 'duration_min': mins}
