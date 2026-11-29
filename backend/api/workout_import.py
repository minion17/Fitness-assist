"""Workout history from another app's CSV export (Strong, Hevy, FORM. and the like), so people come over with their
progress. Columns are found by their names; each workout becomes a log "written afterwards": it counts for progress,
records and the coach, not for XP, duels or ratings. Importing the same file twice adds nothing."""
import csv
import io
import re
from collections import defaultdict
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from backend.api.deps import get_or_create_user, telegram_user
from backend.core import clock
from backend.database.db import AsyncSession, get_session
from backend.database.models import Exercise, ProgramExercise, WorkoutLog, WorkoutSet

router = APIRouter(prefix="/api")
MAX_SETS = 20000
LB = 0.45359237

# header (lowercase) -> field; first match wins
COLUMNS = {
    "date": ("date", "start_time", "start time", "дата", "дата тренировки", "started_at"),
    "end": ("end_time", "end time", "окончание"),
    "workout": ("workout name", "title", "workout", "тренировка", "название тренировки"),
    "exercise": ("exercise name", "exercise_title", "exercise", "упражнение", "название упражнения"),
    "weight": ("weight", "weight_kg", "weight (kg)", "вес", "вес, кг", "вес (кг)"),
    "weight_lbs": ("weight_lbs", "weight (lbs)"),
    "unit": ("weight unit", "unit", "единицы"),
    "reps": ("reps", "repetitions", "повторы", "повторения", "повт."),
    "seconds": ("seconds", "duration_seconds", "время, с", "секунды"),
    "set_type": ("set_type", "set type", "тип подхода"),
}
DATE_FORMATS = ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d", "%d %b %Y, %H:%M", "%d %B %Y, %H:%M", "%d.%m.%Y %H:%M",
                "%d.%m.%Y %H:%M:%S", "%d.%m.%Y", "%m/%d/%Y %H:%M", "%m/%d/%Y")
# words that name the usual form of a movement, not a variant: "Bench Press" is "Barbell Bench Press - Medium Grip"
PLAIN = frozenset({"medium", "grip", "standard", "regular", "flat", "normal"})
WORD = re.compile(r"[a-zа-яё0-9]+")
SYNONYMS = {"db": "dumbbell", "dumbbells": "dumbbell", "bb": "barbell", "kb": "kettlebell", "presses": "press", "curls": "curl",
            "raises": "raise", "rows": "row", "squats": "squat", "lunges": "lunge", "ups": "up", "pulldowns": "pulldown",
            "extensions": "extension", "flyes": "fly", "flys": "fly", "crunches": "crunch", "pushups": "pushup"}


class ImportIn(BaseModel):
    csv: str = Field(min_length=10, max_length=3_000_000)


def words(text: str) -> frozenset[str]:
    return frozenset(SYNONYMS.get(w, w) for w in WORD.findall(text.lower().replace("ё", "е")))


def parse_date(value: str) -> datetime | None:
    value = value.strip().strip('"')
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        pass
    for f in DATE_FORMATS:
        try:
            return datetime.strptime(value, f)
        except ValueError:
            continue
    return None


def number(value: str | None) -> float | None:
    if value is None or not value.strip():
        return None
    try:
        return float(value.strip().replace(",", ".").replace(" ", ""))
    except ValueError:
        return None


def read_rows(text: str) -> tuple[dict[str, str], list[dict[str, str]]]:
    """The CSV's rows and which of its columns hold what. 422 when date, exercise or reps/time can't be found."""
    text = text.lstrip("﻿")
    first = text.split("\n", 1)[0]
    delimiter = max(",;\t", key=first.count)
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    headers = {h.strip().lower(): h for h in reader.fieldnames or [] if h}
    found = {field: next((headers[n] for n in names if n in headers), None) for field, names in COLUMNS.items()}
    if not found["date"] or not found["exercise"] or not (found["reps"] or found["seconds"]):
        raise HTTPException(422, "Не нашли в файле столбцы с датой, упражнением и повторами. Подходит экспорт Strong, Hevy или FORM. в CSV")
    return {k: v for k, v in found.items() if v}, list(reader)


async def match_exercises(session: AsyncSession, user_id: int, names: set[str]) -> tuple[dict[str, Exercise], list[str]]:
    """Each name in the file -> an exercise here: the same name, else an English name (Strong, Hevy) whose every word is in
    a library exercise's original name (fewest extra words wins, then one our programs use), else a new exercise of the
    user's own."""
    library = list(await session.scalars(select(Exercise).where(
        (Exercise.owner_user_id.is_(None)) | (Exercise.owner_user_id == user_id))))
    by_name = {e.name.lower().replace("ё", "е"): e for e in library}
    by_words = [(words(e.source_id.replace("_", " ")), e) for e in library if e.source_id]
    in_programs = set(await session.scalars(select(ProgramExercise.exercise_id)))
    out: dict[str, Exercise] = {}
    new: list[str] = []
    for raw in names:
        key = raw.strip().lower().replace("ё", "е")
        e = by_name.get(key)
        if e is None and (w := words(raw)):
            fits = [(len(sw - w - PLAIN), ex.id not in in_programs, ex.id, ex) for sw, ex in by_words if w <= sw]
            e = min(fits, key=lambda x: x[:3])[3] if fits else None
        if e is None:
            e = Exercise(name=raw.strip()[:200], owner_user_id=user_id, muscle_groups=[], equipment=[])
            session.add(e)
            by_name[key] = e
            new.append(e.name)
        out[raw] = e
    await session.flush()
    return out, sorted(new)


@router.post("/import/workouts")
async def import_workouts(body: ImportIn, tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    user = await get_or_create_user(tg, session)
    cols, rows = read_rows(body.csv)
    if len(rows) > MAX_SETS:
        raise HTTPException(413, f"В файле больше {MAX_SETS} подходов. Раздели его на части")
    get = lambda r, f: (r.get(cols[f]) or "").strip() if f in cols else ""
    workouts: dict[tuple[datetime, str], list[dict]] = defaultdict(list)
    ends: dict[tuple[datetime, str], datetime] = {}
    bad = 0
    for r in rows:
        at, exercise = parse_date(get(r, "date")), get(r, "exercise")
        reps, seconds = number(get(r, "reps")), number(get(r, "seconds"))
        if at is None or not exercise or not ((reps or 0) > 0 or (seconds or 0) > 0) or get(r, "set_type").lower() == "warmup":
            bad += 1
            continue
        if at.tzinfo is None:
            at = at.replace(tzinfo=clock.tz() or clock.now().tzinfo)
        weight = number(get(r, "weight"))
        if weight is None and (lbs := number(get(r, "weight_lbs"))) is not None:
            weight = lbs * LB
        elif weight is not None and get(r, "unit").lower() in ("lbs", "lb"):
            weight *= LB
        key = (at, get(r, "workout") or "Тренировка")
        workouts[key].append({"exercise": exercise, "reps": int(reps) if reps and reps > 0 else None,
                              "seconds": int(seconds) if not (reps and reps > 0) and seconds else None,
                              "weight": round(min(max(weight or 0, 0), 500), 2)})
        if (end := parse_date(get(r, "end"))) is not None:
            ends[key] = end if end.tzinfo else end.replace(tzinfo=at.tzinfo)
    if not workouts:
        raise HTTPException(422, "В файле нет ни одного подхода с датой и повторами")
    known = set(await session.scalars(select(WorkoutLog.started_at).where(
        WorkoutLog.user_id == user.id, WorkoutLog.started_at.in_([k[0] for k in workouts]))))
    fresh = {k: v for k, v in workouts.items() if k[0] not in known}
    exercises, created = await match_exercises(session, user.id, {s["exercise"] for v in fresh.values() for s in v})
    sets = 0
    for (at, title), items in sorted(fresh.items()):
        w = WorkoutLog(user_id=user.id, title=title[:200], started_at=at, completed_at=ends.get((at, title), at + timedelta(hours=1)),
                       after=True)
        counter: dict[int, int] = defaultdict(int)
        for s in items:
            ex = exercises[s["exercise"]]
            counter[ex.id] += 1
            w.sets.append(WorkoutSet(exercise_id=ex.id, set_number=counter[ex.id], reps=s["reps"], duration_seconds=s["seconds"],
                                     weight_kg=s["weight"]))
        session.add(w)
        sets += len(items)
    await session.commit()
    return {"workouts": len(fresh), "sets": sets, "skipped_workouts": len(workouts) - len(fresh), "skipped_rows": bad,
            "matched": sum(1 for e in exercises.values() if e.owner_user_id is None), "new_exercises": created}
