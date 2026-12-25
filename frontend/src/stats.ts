// Прогресс data: fetched in the background after startup and kept on the phone, so the tab opens with numbers.
import { cache, cached } from './snapshot'
import {accountOwner} from './accountCache'
import { api } from './telegram'
import { calendarWindow } from './progressCalendar'

export type Day = { date: string; kcal: number; protein: number; fat: number; carbs: number; water_ml: number; workouts: number; food_logged?: boolean; goal?: number } // goal: that day's own calorie norm (training / rest)
export type Stats = {
  days: Day[]
  goal: { calories: number; protein: number; fat: number; carbs: number; water_ml: number } | null
  weight: { date: string; kg: number }[]
  exercises: { id: number; name: string; load_mode?: "added"; points: { date: string; kg: number; reps: number; bodyweight_kg?:number|null; total_kg?:number|null }[] }[]
  plan?: { start: string; days: number; planned: number; done: number; away: number; percent: number } | null // the meal plan kept so far
}

export const cachedStats = (days: number) => cached<Stats>(`stats${days}`)

export async function loadStats(days: number): Promise<Stats | null> {
  const owner=accountOwner()
  const s = await api<Stats>(`/api/stats?days=${days}`)
  if(accountOwner()!==owner)return null
  if (s) cache(`stats${days}`, s,owner)
  return s
}

export function prefetchStats(): void {
  loadStats(calendarWindow(30).requestDays).catch(() => {})  // the default period of the tab
}
