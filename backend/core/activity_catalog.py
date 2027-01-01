"""Read-only activity reference and conservative energy estimate.

This module cannot create a WorkoutLog, update XP, or change a user's nutrition
budget. The chosen MET code is an explicitly selected reference condition, not
an inferred RPE, heart rate or measured calorie count.
"""
from copy import deepcopy
from functools import lru_cache
import json
from math import isfinite
from pathlib import Path


CONTENT = Path(__file__).resolve().parents[2] / 'content' / 'activities'
NOTE = ('Ориентировочная оценка по эталону MET, не измерение. Реальный расход зависит от '
        'темпа, техники, рельефа и особенностей организма. Не прибавляй автоматически к дневной норме.')


@lru_cache(maxsize=1)
def _catalog():
    cardio = json.loads((CONTENT / 'cardio.json').read_text(encoding='utf-8'))
    routines = json.loads((CONTENT / 'routines.json').read_text(encoding='utf-8'))
    exercises = {e.get('source_id'): e
                 for name in ('exercises.json', 'translated_exercises.json')
                 for e in json.loads((CONTENT.parent / 'exercises' / name).read_text(encoding='utf-8'))}
    for routine in routines['items']:
        for step in routine['steps']:
            exercise = exercises[step['exercise_source_id']]
            step['name'] = exercise['name']
            step['description'] = step.get('technique_override') or exercise.get('description') or ''
    return {'version': cardio['version'], 'age_range': cardio['age_range'],
            'source_url': cardio['source_url'], 'met_definition_url': cardio['met_definition_url'],
            'calorie_note': NOTE, 'routine_safety': routines['audience'],
            'cardio': cardio['items'], 'routines': routines['items']}


def activity_catalog() -> dict:
    """Fresh copy, so callers cannot mutate the cached catalog."""
    return deepcopy(_catalog())


def _number(value, low, high):
    return not isinstance(value, bool) and isinstance(value, (int, float)) and isfinite(value) and low <= value <= high


def estimate_activity_energy(activity_id: str, variant_code: str | None,
                             duration_seconds: int | float, weight_kg: float | None = None,
                             age: int | None = None) -> dict:
    """Approximate kcal from standard 1 MET ≈ 1 kcal/kg/hour (Compendium).

    ``gross_kcal`` includes estimated resting energy for the interval;
    ``active_kcal`` subtracts the nominal 1 MET, not a measured resting rate.
    No guessed weight, unknown intensity, extrapolation to other age groups,
    or generic fallback to some other activity. Invalid inputs fail explicitly.
    """
    if not _number(duration_seconds, 1, 24 * 3600):
        raise ValueError('Некорректная длительность активности')
    if weight_kg is not None and not _number(weight_kg, 20, 350):
        raise ValueError('Некорректная масса тела')
    if age is not None and (isinstance(age, bool) or not isinstance(age, int) or not 1 <= age <= 130):
        raise ValueError('Некорректный возраст')
    data = _catalog()
    row = next((a for a in data['cardio'] if a['id'] == activity_id), None)
    if row is None:
        raise ValueError('Неизвестный вид активности')
    variant = next((v for v in row['variants'] if v['code'] == variant_code), None)
    if variant_code is not None and variant is None:
        raise ValueError('Эталон MET не соответствует виду активности')
    result = {'activity_id': activity_id, 'variant_code': variant_code, 'method': data['version'],
              'met': variant['met'] if variant else None, 'gross_kcal': None, 'active_kcal': None,
              'estimated': True, 'note': NOTE, 'source_url': variant['source_url'] if variant else data['source_url']}
    if variant is None or weight_kg is None or age is None or not data['age_range'][0] <= age <= data['age_range'][1]:
        return result
    hours = duration_seconds / 3600
    result['gross_kcal'] = round(variant['met'] * weight_kg * hours)
    result['active_kcal'] = round(max(0, variant['met'] - 1) * weight_kg * hours)
    return result
