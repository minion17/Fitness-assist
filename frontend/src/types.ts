// Shapes returned by the backend API.
export type Macros = { kcal: number; protein_g: number; fat_g: number; carbs_g: number }

export type Product = Macros & {
  id: number; name: string; brand: string | null; category: string | null
  portion_g?: number | null; portion_name?: string | null // typical serving, e.g. 610 g «пицца»
  piece_g?: number | null; piece_name?: string | null; ml_g?: number | null; tbsp_g?: number | null // other units, in grams
  retail_key?: string | null; retail_searchable?: boolean
  manufacturer?: string | null; nutrition_basis?: string | null
  sugar_g?: number | null; salt_g?: number | null; fiber_g?: number | null
  storage_state?: 'frozen' | 'chilled' | 'ambient' | null
  preparation_state?: 'raw' | 'ready' | 'requires_cooking' | null
  state_conflict?: boolean
  stores?: string[]
  sources?: { store: string; url: string; observed_date?: string | null; checked_date?: string | null; kind?: string | null; basis?: string }[]
  barcode?: string | null
  unverified?: boolean // added by one user from the package, not yet checked by others
}

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export const MEALS: Record<MealType, string> = { breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин', snack: 'Перекус' }

export type FoodItem = Macros & { id: number; request_id?: string; meal_type: MealType; snack_slot?: string | null; amount_g: number; logged_at: string; product: Product; unit?: string | null; qty?: number | null }
export type FoodDay = { date: string; items: FoodItem[]; totals: Macros }

export type PlannedExercise = {
  exercise_id: number; name: string; sets: number; reps: string; rest_seconds: number; notes: string | null; unit?: 'reps' | 'seconds'; superset?: number | null; planned_weights?: (number | null)[] | null
}
export type ProgramDay = { id: number; day_name: string; day_order: number; exercises: PlannedExercise[] }
export type Program = {
  id: number; name: string; goal: string; level: string; days_per_week: number; description: string | null; is_personal?: boolean
  days: ProgramDay[]
}

export type WorkoutLog = {
  id: number; title: string; program_day_id: number | null; started_at: string; completed_at: string | null; sets: number
  after?: boolean // written in afterwards, not in the player
}

/** Meal that fits the current time of day — preselected when adding food. */
export function mealNow(hour = new Date().getHours()): MealType {
  if (hour < 11) return 'breakfast'
  if (hour < 16) return 'lunch'
  if (hour < 21) return 'dinner'
  return 'snack'
}

/** Next day of the program after the last completed one (wraps around). */
export function nextDay(program: Program, logs: WorkoutLog[]): ProgramDay {
  const ids = new Set(program.days.map((d) => d.id))
  const last = logs.find((l) => l.completed_at && l.program_day_id !== null && ids.has(l.program_day_id))
  if (!last) return program.days[0]
  const i = program.days.findIndex((d) => d.id === last.program_day_id)
  return program.days[(i + 1) % program.days.length]
}

export function completedThisWeek(logs: WorkoutLog[], now = Date.now()): number {
  return logs.filter((l) => l.completed_at && now - Date.parse(l.completed_at) < 7 * 864e5).length
}

export type Measurement = {
  id: number; measured_on: string
  weight_kg: number | null; waist_cm: number | null; chest_cm: number | null; hips_cm: number | null; body_fat_pct: number | null
}
export type MeasureKey = 'weight_kg' | 'waist_cm' | 'chest_cm' | 'hips_cm' | 'body_fat_pct'
export const MEASURES: { key: MeasureKey; label: string; unit: string }[] = [
  { key: 'weight_kg', label: 'Вес', unit: 'кг' },
  { key: 'waist_cm', label: 'Талия', unit: 'см' },
  { key: 'chest_cm', label: 'Грудь', unit: 'см' },
  { key: 'hips_cm', label: 'Бёдра', unit: 'см' },
  { key: 'body_fat_pct', label: '% жира', unit: '%' },
]

/** Latest weight and change over the last 30 days (measurements are newest first). */
export function weightTrend(ms: Measurement[], today = new Date()): { latest: number; delta: number | null } | null {
  const ws = ms.filter((m) => m.weight_kg !== null)
  if (!ws.length) return null
  const latest = ws[0].weight_kg!
  const from = new Date(today.getTime() - 30 * 864e5).toISOString().slice(0, 10)
  const base = [...ws].reverse().find((m) => m.measured_on >= from && m !== ws[0])
  return { latest, delta: base ? Math.round((latest - base.weight_kg!) * 10) / 10 : null }
}

/** Most recent non-empty value of each measure. */
export function latestValues(ms: Measurement[]): Partial<Record<MeasureKey, { value: number; on: string }>> {
  const out: Partial<Record<MeasureKey, { value: number; on: string }>> = {}
  for (const m of ms) for (const { key } of MEASURES) if (out[key] === undefined && m[key] !== null) out[key] = { value: m[key]!, on: m.measured_on }
  return out
}

// "В прошлый раз": sets from the latest workout with this exercise (GET /api/exercises/last)
export type LastSet = { reps: number | null; duration_seconds: number | null; weight_kg: number }
export type Effort = 'easy' | 'ok' | 'hard'
export type Last = Record<string, { date: string; sets: LastSet[]; effort?: Effort | null; history?: { weight_kg: number; reps: number }[] }>

const kg = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 })
export function lastLabel(sets: LastSet[]): string {
  const one = (x: LastSet) => x.duration_seconds != null ? `${x.duration_seconds} с${x.weight_kg ? ` · ${kg(x.weight_kg)} кг` : ''}`
    : x.weight_kg ? `${kg(x.weight_kg)} кг × ${x.reps}` : `${x.reps} повт.`
  const parts = sets.map(one)
  if (parts.every((p) => p === parts[0])) return parts.length > 1 ? `${parts.length} подх. по ${parts[0]}` : parts[0]
  return parts.join(', ')
}
