import type { Last } from './types'

/** "8-12" -> 12, "10" -> 10, "до отказа" -> null */
export function topReps(plan: string): number | null {
  const n = plan.match(/\d+/g)
  return n ? Number(n[n.length - 1]) : null
}

/** Legacy plans have no verified equipment increments or comparable per-set effort history.
 * Copy exact complete historical slots only; changing the prescription is a manual decision. */
export function legacyWeightCarry(entry: Last[string] | undefined, expectedSets: number, shortSleep=false): number[] | null {
  if (!entry || expectedSets < 1 || entry.sets.length !== expectedSets || entry.effort === 'hard' || shortSleep) return null
  if (entry.sets.some(s => s.duration_seconds != null || s.assistance || !Number.isFinite(s.reps) || (s.reps ?? 0) <= 0 || !Number.isFinite(s.weight_kg) || s.weight_kg <= 0)) return null
  return entry.sets.map(s => s.weight_kg)
}

/** Historical feedback is informational, not an automatic load prescription. */
export function advice(entry: Last[string] | undefined, plan: string, expectedSets?: number): string | null {
  if (!entry?.sets.length || (expectedSets != null && entry.sets.length !== expectedSets)) return null
  const top = topReps(plan)
  if (entry.effort === 'hard') return 'В прошлый раз было тяжело. Оцени готовность и выбери рабочий вес самостоятельно.'
  const h = entry.history ?? []
  if (h.length >= 3 && h[0].weight_kg > 0 && h[0].weight_kg <= h[2].weight_kg && top && h[0].reps < top)
    return 'Последние результаты не растут. Проверь нагрузку и восстановление перед тренировкой.'
  if (entry.effort === 'easy' && top && entry.sets.every(s => s.duration_seconds == null && !s.assistance && (s.reps ?? 0) >= top))
    return 'В прошлый раз все подходы дались легко. Сравни рабочие веса и повторы перед изменением нагрузки.'
  return null
}

/** Warm-up sets before a working weight (a common ramp: 50 % × 8, 70 % × 5, 85 % × 2), rounded to 2,5 kg; a light
 * working weight needs one set or none. Not logged — a hint over the first set. */
export function warmup(weight: number): { weight: number; reps: number }[] {
  if (!(weight >= 20)) return []
  const ramp = weight >= 40 ? [[0.5, 8], [0.7, 5], [0.85, 2]] : [[0.5, 10]]
  const sets = ramp.map(([k, reps]) => ({ weight: Math.round((weight * k) / 2.5) * 2.5, reps }))
  return sets.filter((x, i) => x.weight > 0 && x.weight < weight && sets.findIndex((y) => y.weight === x.weight) === i)
}
