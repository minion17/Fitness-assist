"""Exercise library extras: the exercise photos (from free-exercise-db, Unlicense) cached here, and the week's muscle load."""
import asyncio
import json
import re
from datetime import timedelta
from io import BytesIO
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response
from PIL import Image
from sqlalchemy import func, select

from backend.database.food_history import nutrient_col
from backend.api.activity_reference import router as activity_reference_router
from backend.api.activity_sessions import router as activity_sessions_router
from backend.api.deps import get_or_create_user, telegram_user
from backend.core import clock
from backend.core.nutrition import daily_targets
from backend.database.db import AsyncSession, get_session
from backend.database.models import (
    DailyCheckin,
    Exercise,
    FoodLog,
    Product,
    Profile,
    Program,
    ProgramDay,
    ProgramExercise,
    WorkoutLog,
    WorkoutSet,
)

router = APIRouter(prefix="/api")
router.include_router(activity_reference_router)
router.include_router(activity_sessions_router)
SOURCE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/"
CACHE = Path(__file__).resolve().parents[2] / "cache" / "exercise-images"
# the camera moved between the two photos: photo 1 onto photo 0 as [scale, dx, dy], the shift in widths of the photo
SHIFT: dict[str, list[float]] = json.loads((Path(__file__).resolve().parents[2] / "content" / "exercises" / "photo_shift.json").read_text())
NAME = re.compile(r"^[A-Za-z0-9_\-(),.']{1,90}$")
# Source metadata is committed and versioned with the training library. The public
# <img> endpoint must not let arbitrary IDs trigger outbound requests or grow locks.
_SOURCE_CATALOG = Path(__file__).resolve().parents[2] / "content" / "exercises" / "sources" / "free-exercise-db.json"
PHOTO_KEYS = frozenset(
    (item["id"], n)
    for item in json.loads(_SOURCE_CATALOG.read_text(encoding="utf-8"))
    for n in (0, 1)
    if f'{item["id"]}/{n}.jpg' in item.get("images", [])
)
_slots = asyncio.Semaphore(4)  # a list of thumbnails must not hit GitHub with 40 requests at once
_locks: dict[str, asyncio.Lock] = {}  # bounded by PHOTO_KEYS; retain locks to avoid replacing them while waiters exist


def hold_still(img: Image.Image, n: int, scale: float, dx: float, dy: float) -> Image.Image:
    """Photo n in a window common to both, so that only the person moves: a small shift is cropped, a larger one leaves a margin."""
    w, h = img.size
    zoom = 1.0 if n == 0 else scale
    at = [0.0, 0.0] if n == 0 else [dx * w + (1 - scale) * w / 2, dy * w + (1 - scale) * h / 2]  # where this photo's corner lands
    img = img.resize((round(w * zoom), round(h * zoom)), Image.Resampling.LANCZOS)
    lo, hi = [], []
    for size, d in ((w, dx * w + (1 - scale) * w / 2), (h, dy * w + (1 - scale) * h / 2)):
        ends = (0.0, float(size)), (d, d + size * scale)
        crop = abs(ends[0][0] - ends[1][0]) <= size * 0.06 and abs(ends[0][1] - ends[1][1]) <= size * 0.06
        lo.append((max if crop else min)(ends[0][0], ends[1][0]))
        hi.append((min if crop else max)(ends[0][1], ends[1][1]))
    out = Image.new("RGB", (round(hi[0] - lo[0]), round(hi[1] - lo[1])), "#17181b")  # .exercise-motion
    x, y = round(at[0] - lo[0]), round(at[1] - lo[1])
    out.paste(img, (x, y))
    return out


@router.get("/exercise-image/{folder}/{n}.webp")
async def exercise_image(folder: str, n: int):
    """The photo once from GitHub, then from disk: smaller WebP, the phone keeps it for a year. No sign-in: plain <img>."""
    if not NAME.fullmatch(folder) or (folder, n) not in PHOTO_KEYS:
        raise HTTPException(404, "Нет такого фото")
    path = CACHE / folder / (f"{n}-still.webp" if folder in SHIFT else f"{n}.webp")
    if not path.exists():
        lock = _locks.setdefault(f"{folder}/{n}", asyncio.Lock())
        async with lock, _slots:
            if not path.exists():
                try:
                    async with httpx.AsyncClient(timeout=15) as c:
                        r = await c.get(f"{SOURCE}{folder}/{n}.jpg")
                    r.raise_for_status()
                    img = Image.open(BytesIO(r.content)).convert("RGB")
                except (httpx.HTTPError, OSError):
                    raise HTTPException(404, "Фото недоступно") from None
                img.thumbnail((640, 640))
                if folder in SHIFT:
                    img = hold_still(img, n, *SHIFT[folder])
                path.parent.mkdir(parents=True, exist_ok=True)
                tmp = path.with_suffix(".tmp")
                img.save(tmp, "WEBP", quality=72)
                tmp.replace(path)
    return Response(path.read_bytes(), media_type="image/webp", headers={"Cache-Control": "public, max-age=31536000, immutable"})


@router.get("/muscles/week")
async def muscles_week(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """Sets per muscle over the last 7 days: a set counts 1 for the exercise's main muscles and ½ for the helpers."""
    user = await get_or_create_user(tg, session)
    since = clock.local_start(clock.today() - timedelta(days=6))
    rows = await session.execute(
        select(Exercise.primary_muscles, Exercise.secondary_muscles)
        .join(WorkoutSet, WorkoutSet.exercise_id == Exercise.id).join(WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id)
        .where(WorkoutLog.user_id == user.id, WorkoutLog.started_at >= since))
    load: dict[str, float] = {}
    for primary, secondary in rows:
        for m in primary or []:
            load[m] = load.get(m, 0) + 1
        for m in secondary or []:
            load[m] = load.get(m, 0) + 0.5
    return {"days": 7, "sets": {m: round(v, 1) for m, v in sorted(load.items(), key=lambda x: -x[1])}}


@router.get("/exercises/{exercise_id}/alternatives")
async def exercise_alternatives(exercise_id: int, program_day_id: int | None = None, planned_item_id: int | None = None, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """What to do instead when the rack or the machine is taken: the same main muscle, other equipment first, then the
    same kind of movement (compound / isolation). Six at most."""
    user = await get_or_create_user(tg, session)
    e = await session.get(Exercise, exercise_id)
    if e is None or e.owner_user_id not in (None, user.id):
        raise HTTPException(404, "Упражнение не найдено")
    if program_day_id is not None or planned_item_id is not None:
        from backend.core.training_substitutions import compatible_substitutes
        from backend.core.training_feedback import ADAPTIVE_PROGRAM
        program = await session.scalar(select(Program).join(ProgramDay).where(ProgramDay.id==program_day_id,
            Program.owner_user_id==user.id,Program.goal==ADAPTIVE_PROGRAM))
        item=await session.get(ProgramExercise,planned_item_id) if planned_item_id is not None else None
        if program is None or item is None or item.program_day_id!=program_day_id or item.exercise_id!=exercise_id:
            raise HTTPException(404,"Назначение не найдено")
        profile=await session.get(Profile,user.id)
        context=program.training_context or {}
        request=context.get('request') or {}
        if profile is not None and context.get('profile_equipment') is not None and sorted(profile.equipment or [])!=context['profile_equipment']:
            return []
        rows=(await session.scalars(select(Exercise).where(Exercise.owner_user_id.is_(None),Exercise.id!=exercise_id))).all()
        best=compatible_substitutes(e,rows,profile,request,timed=item.unit=='seconds')
        return [{"id":x.id,"name":x.name,"source_id":x.source_id,"equipment":x.equipment or [],"is_bodyweight":x.is_bodyweight} for x in best]
    if not e.primary_muscles:
        return []
    rows = await session.scalars(select(Exercise).where(
        Exercise.id != e.id, Exercise.owner_user_id.is_(None), Exercise.primary_muscles.any(e.primary_muscles[0]),
        Exercise.category == (e.category or "strength")))
    same_gear = set(e.equipment or [])

    def score(x: Exercise) -> tuple:
        return (set(x.equipment or []) != same_gear, x.mechanic == e.mechanic, x.primary_muscles == e.primary_muscles, -len(x.name))

    best = sorted(rows, key=score, reverse=True)[:6]
    return [{"id": x.id, "name": x.name, "source_id": x.source_id, "equipment": x.equipment or [], "is_bodyweight": x.is_bodyweight} for x in best]


RECOVERY_HOURS = (48, 72)  # a muscle after up to 6 hard sets / more (the usual 48–72 h guideline)


@router.get("/muscles/readiness")
async def muscles_readiness(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """How rested each muscle trained in the last 4 days is: 0 — just worked, 1 — ready. From its last workout: the
    sets it got there (main 1, helper ½) set how long it needs, 48 or 72 hours. Untrained muscles are not listed: ready."""
    user = await get_or_create_user(tg, session)
    return {"muscles": await readiness(session, user.id)}


async def readiness(session: AsyncSession, user_id: int) -> dict[str, dict]:
    now = clock.now()
    rows = await session.execute(
        select(WorkoutLog.id, WorkoutLog.started_at, Exercise.primary_muscles, Exercise.secondary_muscles)
        .join(WorkoutSet, WorkoutSet.workout_log_id == WorkoutLog.id).join(Exercise, Exercise.id == WorkoutSet.exercise_id)
        .where(WorkoutLog.user_id == user_id, WorkoutLog.started_at >= now - timedelta(days=4))
        .order_by(WorkoutLog.started_at.desc()))
    last: dict[str, tuple[int, object, float]] = {}  # muscle -> (its latest workout, when, sets there)
    for log_id, at, primary, secondary in rows:
        for muscles, weight in ((primary or [], 1.0), (secondary or [], 0.5)):
            for m in muscles:
                if m not in last:
                    last[m] = (log_id, at, 0.0)
                if last[m][0] == log_id:
                    last[m] = (log_id, at, last[m][2] + weight)
    out = {}
    for m, (_, at, sets) in last.items():
        need = RECOVERY_HOURS[sets > 6]
        passed = (now - at).total_seconds() / 3600
        if passed < need:
            out[m] = {"ready": round(passed / need, 2), "hours_left": max(1, round(need - passed)), "sets": round(sets, 1)}
    return dict(sorted(out.items(), key=lambda x: x[1]["ready"]))


@router.get("/training/today")
async def training_today(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    """What the diary says for today's workout: a short night (the check-in's «меньше 6 часов») means no weight increase;
    the protein eaten so far against the norm, for «добери белок после тренировки»."""
    user = await get_or_create_user(tg, session)
    c = await session.get(DailyCheckin, (user.id, clock.today()))
    eaten = await session.scalar(select(func.sum(FoodLog.amount_g * nutrient_col("protein_g") / 100)).join(Product, Product.id == FoodLog.product_id)
                                 .where(FoodLog.user_id == user.id, FoodLog.logged_at >= clock.local_start(clock.today())))
    p = await session.get(Profile, user.id)
    target = p and daily_targets(p.sex, p.birth_year, p.height_cm, p.weight_kg, p.activity, p.goal, p.kcal_override)["protein"]
    return {"short_sleep": bool(c and c.sleep == 1), "protein": round(eaten or 0), "protein_target": target or None}
