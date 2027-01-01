// Shapes returned by the backend API.
export type Macros = { kcal: number; protein_g: number; fat_g: number; carbs_g: number }

export type Product = Macros & {
  id: number; name: string; brand: string | null; category: string | null
  portion_g?: number | null; portion_name?: string | null // typical serving, e.g. 610 g «пицца»
  piece_g?: number | null; piece_name?: string | null; ml_g?: number | null; tbsp_g?: number | null // other units, in grams
  barcode?: string | null
  nutrition_source?: { kind: 'home_estimate'; kcal_range: [number, number] } |
    { kind: 'retailer_label'; retailer: string; url: string; pack_g: number; checked_at: string }
  nutrition_basis_ml?: number | null // original label basis, when catalogue provenance is available
  density_approximate?: boolean // mass conversion is estimated, not measured
  unverified?: boolean // added by one user from the package, not yet checked by others
}

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export const MEALS: Record<MealType, string> = { breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин', snack: 'Перекус' }

export type FoodItem = Macros & { id: number; client_request_id?: string | null; meal_type: MealType; snack_slot?: string | null; amount_g: number; logged_at: string; product: Product; unit?: string | null; qty?: number | null }
export type FoodDay = { date: string; items: FoodItem[]; totals: Macros }

export type PlannedExercise = {
  planned_item_id?: number; exercise_id: number; name: string; source_id?: string | null; is_bodyweight?: boolean; sets: number; reps: string; rest_seconds: number; notes: string | null; unit?: 'reps' | 'seconds'; superset?: number | null; planned_weights?: (number | null)[] | null
}
export type TrainingDurationHistory = { sample_count:number; last_minutes:number; median_minutes?:number; min_minutes?:number; max_minutes?:number }
export type ProgramDay = { id: number; day_name: string; day_order: number; estimated_minutes?: number; duration_history?:TrainingDurationHistory; planned_round?:number; phase_label?:string; exercises: PlannedExercise[] }
export type TrainingPhase = {from_round:number;to_round:number;kind:string;label:string;description:string;set_delta:number}
export type TrainingSchedule = {kind:'weekly'; weekdays:number[]} | {kind:'flexible';sessions:number;anchor?:string}
  | {kind:'2_2';anchor:string} | {kind:'7_7';anchor:string;sessions:number}
export const scheduleLabel = (kind: TrainingSchedule['kind']) => ({weekly:'По дням недели',flexible:'Свободный график','2_2':'2/2','7_7':'Вахта 7/7'}[kind])
export const formatTrainingDate = (iso: string) => iso.slice(8,10)+'.'+iso.slice(5,7)
export type AssignmentEvent={action:'skipped'|'rescheduled';from:string;to:string;day_id:number;round:number;recorded_on:string}
export type TrainingAssignmentView={status:'due'|'missed'|'upcoming'|'completed'; due_date:string|null;next_date:string|null;day_id:number|null;round:number|null;events:AssignmentEvent[];performed_today?:boolean}
export type Program = {
  id: number; name: string; goal: string; level: string; days_per_week: number; description: string | null; is_personal?: boolean
  days: ProgramDay[]
  phase_prescriptions?: (TrainingPhase & {days:ProgramDay[]})[]
  schedule?: (TrainingSchedule & {next_date:string | null;assignment?:TrainingAssignmentView}) | null
  cycle?: { weeks: number; completed_rounds: number; next_day_id: number | null; completed_by_day?: Record<number,number>; partial_sessions?:number; substituted_sessions?:number } | null
  strength_target?: { exercise_id: number; weight_kg: number; reps: number; reached: boolean } | null
  training_context?: { origin:string; request?:Partial<import("./ProgramBuilder").VerifiedTrainingRequest> & Pick<import("./ProgramBuilder").VerifiedTrainingRequest,"goal"|"priority"|"equipment">; session_minutes?:number; quality?:{status:string;limitations:{code:string;message:string}[];sets_per_rotation:Record<string,number>}; source_program_id?:number }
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
  const prescribed = program.days.find(d => d.id === program.cycle?.next_day_id)
  if (prescribed) return prescribed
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
export type LastSet = { reps: number | null; duration_seconds: number | null; weight_kg: number; assistance?: string | null }
export type Effort = 'easy' | 'ok' | 'hard'
export type Last = Record<string, { date: string; sets: LastSet[]; effort?: Effort | null; history?: { weight_kg: number; reps: number }[] }>

const kg = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 })
export function lastLabel(sets: LastSet[]): string {
  const one = (x: LastSet) => x.assistance ? `${x.reps} повт. · ${x.assistance}` : x.duration_seconds != null ? `${x.duration_seconds} с${x.weight_kg ? ` · ${kg(x.weight_kg)} кг` : ''}`
    : x.weight_kg ? `${kg(x.weight_kg)} кг × ${x.reps}` : `${x.reps} повт.`
  const parts = sets.map(one)
  if (parts.every((p) => p === parts[0])) return parts.length > 1 ? `${parts.length} подх. по ${parts[0]}` : parts[0]
  return parts.join(', ')
}
