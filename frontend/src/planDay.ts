// Today's meal plan against the diary: how big the dishes still ahead should be, and the same dishes once more.
import { api, putJson } from './telegram'

type PlanMeal = { meal?: 'breakfast' | 'lunch' | 'snack' | 'dinner'; nutrition: { kcal: number }; completed: boolean; away?: boolean }

/** Portion for the dishes not eaten yet, so the day still lands on the plan's calories: what was eaten off-plan
 *  (or less than planned) is taken from, or added to, the rest. null when the plan holds as it is. */
export function restOfDay(meals: PlanMeal[], eatenKcal: number): number | null {
  // A part-day plan cannot use whole-day diary calories as its own target.
  // Existing generic callers without slot metadata retain their previous behavior.
  if (meals.some(m => m.meal !== undefined) && !['breakfast','lunch','dinner'].every(slot => meals.some(m=>m.meal===slot))) return null
  const open = meals.filter(m => !m.completed && !m.away)
  const ahead = open.reduce((n, m) => n + m.nutrition.kcal, 0)
  if (!open.length || ahead <= 0) return null
  const total = meals.reduce((n, m) => n + m.nutrition.kcal, 0) // an «вне дома» dish's place is taken by what was eaten instead
  const k = Math.round(Math.min(1.3, Math.max(0.5, (total - eatenKcal) / ahead)) * 10) / 10
  return Math.abs(k - 1) < 0.15 ? null : k
}

type Saved = { input: unknown; plan: { days: unknown[] }; start?: string | null }
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** The saved plan once more, from the day after it ends (today if it's over). Returns that first day. */
export async function repeatSaved(saved: Saved, today = iso(new Date())): Promise<string> {
  const end = new Date(`${saved.start ?? today}T12:00`)
  end.setDate(end.getDate() + saved.plan.days.length)
  const first = iso(end) > today ? iso(end) : today
  await api('/api/meal-plan', putJson({ input: saved.input, plan: saved.plan, start: first }))
  return first
}
