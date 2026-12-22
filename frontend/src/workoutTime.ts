import type { ProgramDay } from './types'

/** Approximate time including warmup, both sides, setup and prescribed rests. */
export function workoutMinutes(day: ProgramDay): number {
  if (typeof day.estimated_minutes === "number" && day.estimated_minutes > 0) return day.estimated_minutes
  const sec = day.exercises.reduce((n, e) => {
    const timed = e.unit === 'seconds' || /сек/i.test(e.reps)
    const numbers = e.reps.match(/\d+/g)?.map(Number)
    const upper = numbers?.length ? Math.max(...numbers) : 10
    const work = timed ? upper : upper * 3
    const sides = /на каждую (сторону|руку|ногу)|в каждую сторону/i.test(e.notes ?? '') ? 2 : 1
    return n + 60 + e.sets * work * sides + Math.max(0, e.sets - 1) * (e.rest_seconds ?? 60)
  }, 300)
  return Math.max(5, Math.round(sec / 60))
}
