"""Private actual session history. No strength sets, XP, or automatic calories."""
import hashlib
import json
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictInt, StrictFloat, UUID4
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from backend.api import legal
from backend.api.deps import telegram_user
from backend.core import clock
from backend.core.activity_catalog import activity_catalog, estimate_activity_energy
from backend.core.activity_history import recent_hard_leg_cardio
from backend.database.db import AsyncSession, get_session
from backend.database.models import ActivitySession, ActivitySessionCancellation, User

router = APIRouter(prefix='/activity-sessions')


class ActivityIn(BaseModel):
    model_config = ConfigDict(extra='forbid')
    request_id: UUID4
    activity_id: str = Field(min_length=1, max_length=48)
    session_type: Literal['cardio', 'mobility_recovery'] = 'cardio'
    started_at: AwareDatetime
    ended_at: AwareDatetime
    duration_seconds: StrictInt = Field(ge=1, le=24*3600)
    distance_km: StrictFloat | StrictInt | None = Field(default=None, gt=0, le=1000, allow_inf_nan=False)
    rpe: StrictInt | None = Field(default=None, ge=1, le=10)
    variant_code: str | None = Field(default=None, min_length=5, max_length=5)
    weight_kg: StrictFloat | StrictInt | None = Field(default=None, ge=20, le=350, allow_inf_nan=False)
    age: StrictInt | None = Field(default=None, ge=1, le=130)


async def _owner(tg: dict, session: AsyncSession) -> User:
    # Serializes concurrent requests and consent/account changes. Never creates
    # an account just for reading/writing private exercise history.
    user = await session.scalar(select(User).where(User.telegram_id == tg['id']).with_for_update())
    if user is None or not legal.agreed(user):
        raise HTTPException(403, 'Сначала подтверди согласие на обработку данных в профиле')
    clock.use_tz(tg.get('tz') if clock.valid(tg.get('tz')) else user.device_tz)
    return user


def _out(row: ActivitySession) -> dict:
    fields = ('request_id', 'session_type', 'activity_id', 'started_at', 'ended_at',
              'duration_seconds', 'distance_km', 'rpe', 'variant_code', 'weight_kg', 'age',
              'energy_method', 'gross_kcal', 'active_kcal')
    return {**{f: getattr(row, f) for f in fields},
            'intensity': ('light' if row.rpe <= 3 else 'moderate' if row.rpe <= 6 else 'high') if row.rpe is not None else None,
            'energy_estimated': row.energy_method is not None}


def _normalize(body: ActivityIn):
    values = body.model_dump()
    for field in ('started_at', 'ended_at'):
        values[field] = values[field].astimezone(timezone.utc)
    values['request_id'] = str(values['request_id'])
    for field in ('weight_kg', 'distance_km'):
        if values[field] is not None:
            values[field] = float(values[field])
    encoded = json.dumps(values, sort_keys=True, default=str, separators=(',', ':'))
    return values, hashlib.sha256(encoded.encode()).hexdigest()


def _validate(body: ActivityIn, now: datetime):
    elapsed = (body.ended_at - body.started_at).total_seconds()
    if not 1 <= elapsed <= 24*3600 or body.duration_seconds > elapsed + 0.001:
        raise HTTPException(422, 'Активное время должно быть в пределах времени занятия')
    if body.ended_at > now or body.started_at < now - timedelta(days=365):
        raise HTTPException(422, 'Занятие должно быть в пределах последних 365 дней, не в будущем')
    catalog = activity_catalog()
    if body.session_type == 'mobility_recovery':
        if not any(r['id'] == body.activity_id for r in catalog['routines']):
            raise HTTPException(422, 'Неизвестный комплекс')
        if any(value is not None for value in (body.distance_km, body.variant_code, body.weight_kg, body.age)):
            raise HTTPException(422, 'Комплекс восстановления не рассчитывает расстояние и калории')
        return {}
    activity = next((a for a in catalog['cardio'] if a['id'] == body.activity_id), None)
    if activity is None or body.rpe is None:
        raise HTTPException(422, 'Укажи существующую активность и субъективную нагрузку')
    if body.distance_km is not None and (not activity['distance_optional'] or body.distance_km*3600/body.duration_seconds > 150):
        raise HTTPException(422, 'Проверь расстояние и активное время')
    # A user can choose not to provide estimate inputs. No guesses from profile.
    try:
        estimate = estimate_activity_energy(body.activity_id, body.variant_code, body.duration_seconds,
                                            body.weight_kg, body.age)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if estimate['active_kcal'] is None:
        return {}
    return {'energy_method': estimate['method'], 'gross_kcal': estimate['gross_kcal'], 'active_kcal': estimate['active_kcal']}


@router.get('')
async def history(days: int = Query(30, ge=1, le=365), tg: dict = Depends(telegram_user),
                  session: AsyncSession = Depends(get_session)):
    user = await _owner(tg, session)
    since = clock.local_start(clock.today() - timedelta(days=days-1))
    rows = (await session.scalars(select(ActivitySession).where(
        ActivitySession.user_id == user.id, ActivitySession.ended_at >= since
    ).order_by(ActivitySession.ended_at.desc()).limit(1000))).all()
    return {'items': [_out(row) for row in rows], 'days': days, 'limited': len(rows) == 1000}


@router.get('/recent-hard-leg-load')
async def hard_leg_load(hours: int = Query(72, ge=1, le=168), tg: dict = Depends(telegram_user),
                        session: AsyncSession = Depends(get_session)):
    user = await _owner(tg, session)
    return await recent_hard_leg_cardio(session, user.id, clock.now(), hours)


@router.post('')
async def create(body: ActivityIn, tg: dict = Depends(telegram_user),
                 session: AsyncSession = Depends(get_session)):
    user = await _owner(tg, session)
    values, fingerprint = _normalize(body)
    request_id = values['request_id']
    if await session.get(ActivitySessionCancellation, (user.id, request_id)):
        raise HTTPException(409, 'Запись была удалена. Для восстановления создай новую запись')
    existing = await session.scalar(select(ActivitySession).where(
        ActivitySession.user_id == user.id, ActivitySession.request_id == request_id))
    if existing is not None:
        if existing.request_fingerprint != fingerprint:
            raise HTTPException(409, 'Этот идентификатор уже использован для другой записи')
        return _out(existing)
    estimate = _validate(body, clock.now())
    # User row lock makes concurrent requests safe. Adjacent activity intervals
    # are allowed; overlapping entries (including unlike activities) aren't.
    if await session.scalar(select(ActivitySession.id).where(
        ActivitySession.user_id == user.id, ActivitySession.started_at < body.ended_at,
        ActivitySession.ended_at > body.started_at).limit(1)):
        raise HTTPException(409, 'Это время уже пересекается с записанной активностью')
    row = ActivitySession(user_id=user.id, request_fingerprint=fingerprint, **values, **estimate)
    session.add(row)
    await session.commit()
    return _out(row)


@router.get('/{request_id}')
async def request_status(request_id: UUID4, tg: dict = Depends(telegram_user),
                         session: AsyncSession = Depends(get_session)):
    """Resolve one uncertain request without pagination or exposing another owner."""
    user = await _owner(tg, session)
    row = await session.scalar(select(ActivitySession).where(
        ActivitySession.user_id == user.id, ActivitySession.request_id == str(request_id)))
    if row is None:
        raise HTTPException(404, 'Запись не найдена')
    return _out(row)


@router.delete('/{request_id}', status_code=204)
async def remove(request_id: UUID4, tg: dict = Depends(telegram_user),
                 session: AsyncSession = Depends(get_session)):
    user = await _owner(tg, session)
    key = str(request_id)
    row = await session.scalar(select(ActivitySession).where(
        ActivitySession.user_id == user.id, ActivitySession.request_id == key))
    if row is None:
        if await session.get(ActivitySessionCancellation, (user.id, key)):
            return Response(status_code=204)
        raise HTTPException(404, 'Запись не найдена')
    await session.execute(insert(ActivitySessionCancellation).values(
        user_id=user.id, request_id=key).on_conflict_do_nothing())
    await session.delete(row)
    await session.commit()
    return Response(status_code=204)
