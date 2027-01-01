import type { PlannedExercise, ProgramDay } from './types'
import {accountOwner,readPrivate,writePrivate,removePrivate} from './accountCache'
// The workout in progress, kept on the phone: leave it to log food and come back to the same set, timer and records.
// Saved sets are on the server already; this keeps what is only on screen (inputs, current exercise, rest).
export type ActiveWorkout = {
  programId: number; dayId: number; title: string; logId: number | null; sessionRequestId?: string; startedAt: number; cur: number
  sets: { reps: string; weight: string; assistance?: string; saved: boolean; id?: number; requestId?:string }[][]
  records: string[]; rest: { until: number; total: number; next: string } | null
  workClock?: { exercise: number; set: number; start: number; stoppedSeconds?: number } | null
  restClock?: { end: number; result: string; ei: number; si: number } | null // the «Отдых» clock over the set table
  list?: boolean // restore the all-exercise view across minimize/reload
  plannedDay?: ProgramDay // keep the exact live assignment if a phase changes elsewhere
  changedSlots?: string[] // provenance: older drafts lacking this are never overwritten
  swapped?: Record<number, PlannedExercise> // exercises replaced for this workout only
}

const KEY = 'setly-active-workout'
const STALE = 6 * 3600 * 1000 // a workout left open for hours is over

export function loadActive(owner=accountOwner()): ActiveWorkout | null {
  try {
    const a = readPrivate<ActiveWorkout|null>(KEY,null,owner)
    return a && Number.isFinite(a.startedAt) && a.startedAt<=Date.now() && Date.now() - a.startedAt < STALE && Array.isArray(a.sets) && Array.isArray(a.records) ? a : null
  } catch { return null }
}

export function saveActive(a: ActiveWorkout | null,owner=accountOwner()) {
  if(a)writePrivate(KEY,a,owner);else removePrivate(KEY,owner)
  window.dispatchEvent(new Event(KEY))
}

export const ACTIVE_EVENT = KEY
