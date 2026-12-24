"""Synthetic, local-only health diary. No diagnosis, advice or trainer access."""
from datetime import date
import logging
import math
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StringConstraints, field_validator, model_validator
from sqlalchemy import select

from backend.api.deps import get_or_create_user, telegram_user
from backend.core import clock, dev_auth
from backend.core.config import settings
from backend.database.db import AsyncSession, get_session
from backend.database.models import HealthDiaryRecord, User

CONSENT_VERSION = 'local-test-v1'
INACTIVE = 'inactive'
MAX_LABS, MAX_PLANS, MAX_INTAKES = 1000, 50, 20000
SLOTS = ('morning', 'day', 'evening', 'night')
Slot = Literal['morning', 'day', 'evening', 'night']
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Unit = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]
Reference = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]
Time = Annotated[str, StringConstraints(pattern=r'^(?:[01]\d|2[0-3]):[0-5]\d$')]
NO_CACHE = {'Cache-Control': 'private, no-store', 'Pragma': 'no-cache', 'X-Content-Type-Options': 'nosniff'}
log = logging.getLogger(__name__)


class PrivateRoute(APIRoute):
    """Never return validation inputs or send SQL exception values to bot alerts."""
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def route(request: Request):
            try:
                response = await handler(request)
            except RequestValidationError:
                response = JSONResponse({'detail': 'Проверь поля записи.'}, status_code=422)
            except HTTPException as e:
                response = JSONResponse({'detail': e.detail}, status_code=e.status_code, headers=e.headers)
            except Exception as e:
                log.warning('Health diary request failed: %s', type(e).__name__)
                response = JSONResponse({'detail': 'Не удалось сохранить или загрузить запись.'}, status_code=500)
            response.headers.update(NO_CACHE)
            return response
        return route


router = APIRouter(prefix='/api/health-diary', route_class=PrivateRoute)


class HealthInput(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)


class ConsentIn(HealthInput):
    accepted: StrictBool
    version: Literal['local-test-v1']

    @field_validator('accepted')
    @classmethod
    def explicit_accept(cls, value):
        if value is not True:
            raise ValueError('explicit consent required')
        return value


class LabIn(HealthInput):
    id: UUID
    marker: ShortText
    day: date
    value: float = Field(ge=-999999999999, le=999999999999)
    unit: Unit
    reference: Reference = ''

    @field_validator('value', mode='before')
    @classmethod
    def numeric_only(cls, value):
        if type(value) not in (int, float):
            raise ValueError('numeric input required')
        try:
            if not math.isfinite(value):
                raise ValueError('finite input required')
        except OverflowError:
            raise ValueError('finite input required') from None
        return value


class SupplementIn(HealthInput):
    id: UUID
    name: ShortText
    dose: ShortText
    slots: list[Slot] = Field(min_length=1, max_length=4)
    times: dict[Slot, Time] = Field(default_factory=dict)

    @model_validator(mode='after')
    def schedule(self):
        if len(set(self.slots)) != len(self.slots) or not set(self.times) <= set(self.slots):
            raise ValueError('time only for distinct selected slots')
        self.slots = [slot for slot in SLOTS if slot in self.slots]
        return self


class IntakeIn(HealthInput):
    day: date
    slot: Slot
    plan_id: UUID | None = None
    done: StrictBool

    @model_validator(mode='after')
    def unmark_one(self):
        if not self.done and self.plan_id is None:
            raise ValueError('unmark a single intake')
        return self


async def diary_owner(request: Request, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)) -> User:
    # Auth additionally checks loopback peer, Host, proxy headers and negative ID.
    if not settings.dev_auth or not -1000 <= tg['id'] <= -1 or request.headers.get('authorization', '') != f'tma dev={tg["id"]}':
        raise HTTPException(404, 'Дневник доступен только в локальном тестовом режиме.')
    try:
        dev_auth.check_startup()
    except RuntimeError:
        raise HTTPException(404, 'Дневник доступен только в локальном тестовом режиме.') from None
    user = await get_or_create_user(tg, session)
    locked = await session.scalar(select(User).where(User.id == user.id).with_for_update())
    if locked is None:
        raise HTTPException(404, 'Аккаунт не найден.')
    return locked


async def load_diary(session: AsyncSession, user: User) -> HealthDiaryRecord | None:
    return await session.get(HealthDiaryRecord, user.id)


async def consent_challenge(session: AsyncSession, user: User) -> HealthDiaryRecord:
    row = await load_diary(session, user)
    if row is None:
        # Inactive row is only a challenge, not consent or health data.
        row = HealthDiaryRecord(user_id=user.id, consent_version=INACTIVE, consent_id=str(uuid4()), consent_at=clock.now(), labs=[], supplements=[], intakes=[])
        session.add(row)
        await session.commit()
    return row


def current_consent(row: HealthDiaryRecord | None) -> bool:
    return row is not None and row.consent_version == CONSENT_VERSION


def state(row: HealthDiaryRecord | None, *, today_only=False) -> dict:
    active = current_consent(row)
    day = clock.today().isoformat()
    return {'consent': active, 'consent_version': CONSENT_VERSION,
            'consent_id': row.consent_id if row is not None else None,
            'consent_at': row.consent_at.isoformat() if active else None,
            'day': day, 'labs': row.labs if active and not today_only else [],
            'supplements': row.supplements if active else [],
            'intakes': ([i for i in row.intakes if i['day'] == day] if today_only else row.intakes) if active else []}


def require_consent(row: HealthDiaryRecord | None, token: str | None) -> HealthDiaryRecord:
    if not current_consent(row):
        raise HTTPException(403, 'Сначала подтверди тестовое согласие.')
    if row.consent_id != token:
        raise HTTPException(409, 'Согласие изменилось. Обнови дневник.')
    return row


Owner = Annotated[User, Depends(diary_owner)]
Session = Annotated[AsyncSession, Depends(get_session)]
ConsentToken = Annotated[str | None, Header(alias='X-Health-Consent', max_length=36)]


@router.get('')
async def get_diary(user: Owner, session: Session):
    return state(await consent_challenge(session, user))


@router.get('/today')
async def get_today(user: Owner, session: Session):
    return state(await consent_challenge(session, user), today_only=True)


@router.post('/consent')
async def give_consent(body: ConsentIn, user: Owner, session: Session, token: ConsentToken = None):
    row = await load_diary(session, user)
    if row is None or row.consent_id != token:
        raise HTTPException(409, 'Согласие изменилось. Обнови дневник.')
    if row.consent_version != body.version:
        row.consent_version, row.consent_at = body.version, clock.now()
    await session.commit()
    return state(row)


@router.delete('/consent')
async def revoke_consent(user: Owner, session: Session, token: ConsentToken = None):
    row = await consent_challenge(session, user)
    if row.consent_id != token:
        raise HTTPException(409, 'Согласие изменилось. Обнови дневник.')
    # Retain no health data; the new inactive token prevents a delayed grant
    # or write from reactivating a withdrawn consent. Account deletion cascades.
    row.labs, row.supplements, row.intakes = [], [], []
    row.consent_version, row.consent_id, row.consent_at = INACTIVE, str(uuid4()), clock.now()
    await session.commit()
    return state(row)


@router.delete('/records')
async def clear_records(user: Owner, session: Session, token: ConsentToken = None):
    row = require_consent(await load_diary(session, user), token)
    row.labs, row.supplements, row.intakes = [], [], []
    row.consent_id = str(uuid4())  # prevent stale writes after clearing
    await session.commit()
    return state(row)


@router.get('/export')
async def export_records(user: Owner, session: Session, token: ConsentToken = None):
    row = require_consent(await load_diary(session, user), token)
    content=state(row); content.pop('consent_id')
    return JSONResponse(content, headers={'Content-Disposition': 'attachment; filename="nextly-health-diary.json"'})


def add_unique(rows: list[dict], record: dict, limit: int) -> list[dict]:
    previous = next((r for r in rows if r['id'] == record['id']), None)
    if previous is not None:
        if previous != record:
            raise HTTPException(409, 'Запись с таким ID уже существует.')
        return rows
    if len(rows) >= limit:
        raise HTTPException(409, 'Достигнут лимит тестового дневника.')
    return [*rows, record]


def remove_one(rows: list[dict], record_id: UUID) -> list[dict]:
    kept = [r for r in rows if r['id'] != str(record_id)]
    if len(kept) == len(rows):
        raise HTTPException(404, 'Запись не найдена.')
    return kept


@router.post('/labs')
async def add_lab(body: LabIn, user: Owner, session: Session, token: ConsentToken = None):
    row = require_consent(await load_diary(session, user), token)
    if not date(1900, 1, 1) < body.day <= clock.today():
        raise HTTPException(422, 'Дата анализа не может быть будущей.')
    row.labs = add_unique(row.labs, body.model_dump(mode='json'), MAX_LABS)
    await session.commit()
    return state(row)


@router.delete('/labs/{record_id}')
async def remove_lab(record_id: UUID, user: Owner, session: Session, token: ConsentToken = None):
    row = require_consent(await load_diary(session, user), token)
    row.labs = remove_one(row.labs, record_id)
    await session.commit()
    return state(row)


@router.post('/supplements')
async def add_plan(body: SupplementIn, user: Owner, session: Session, token: ConsentToken = None):
    row = require_consent(await load_diary(session, user), token)
    row.supplements = add_unique(row.supplements, body.model_dump(mode='json'), MAX_PLANS)
    await session.commit()
    return state(row)


@router.put('/supplements/{record_id}')
async def edit_plan(record_id: UUID, body: SupplementIn, user: Owner, session: Session, token: ConsentToken = None):
    row = require_consent(await load_diary(session, user), token)
    if body.id != record_id:
        raise HTTPException(422, 'ID записи не совпадает.')
    if not any(r['id'] == str(record_id) for r in row.supplements):
        raise HTTPException(404, 'Запись не найдена.')
    updated = body.model_dump(mode='json')
    row.supplements = [updated if r['id'] == str(record_id) else r for r in row.supplements]
    await session.commit()
    return state(row)


@router.delete('/supplements/{record_id}')
async def remove_plan(record_id: UUID, user: Owner, session: Session, token: ConsentToken = None):
    row = require_consent(await load_diary(session, user), token)
    row.supplements = remove_one(row.supplements, record_id)
    await session.commit()
    return state(row)


@router.post('/intakes')
async def mark_intake(body: IntakeIn, user: Owner, session: Session, token: ConsentToken = None):
    row = require_consent(await load_diary(session, user), token)
    if body.day != clock.today():
        raise HTTPException(422, 'Отмечать можно только приёмы за сегодня.')
    day = body.day.isoformat()
    plans = [p for p in row.supplements if body.slot in p['slots'] and (body.plan_id is None or p['id'] == str(body.plan_id))]
    if body.plan_id is not None and not plans:
        raise HTTPException(404, 'Приём не найден.')
    if not body.done:
        row.intakes = [r for r in row.intakes if (r['planId'], r['day'], r['slot']) != (str(body.plan_id), day, body.slot)]
    else:
        prior = {(r['planId'], r['day'], r['slot']) for r in row.intakes}
        now = clock.now().isoformat()
        new = [{'planId': p['id'], 'day': day, 'slot': body.slot, 'at': now, 'name': p['name'], 'dose': p['dose']}
               for p in plans if (p['id'], day, body.slot) not in prior]
        if len(row.intakes) + len(new) > MAX_INTAKES:
            raise HTTPException(409, 'Достигнут лимит тестового дневника.')
        row.intakes = [*row.intakes, *new]
    await session.commit()
    return state(row, today_only=True)
