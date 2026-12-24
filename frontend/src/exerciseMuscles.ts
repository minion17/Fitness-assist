import exerciseIndex from 'virtual:exercise-index'
import exerciseCatalog from '../../content/exercises/exercises.json'
import type { ProgramDay } from './types'

type Worked = { primary: string[]; secondary: string[] }
const key = (name: string) => name.toLocaleLowerCase('ru-RU')

// main and helper muscles by exercise name, from the bundled catalogs (the same names the programs use)
const BY_NAME = new Map<string, Worked>([
  ...exerciseCatalog.map((e) => {
    const { primary_muscles, secondary_muscles } = e as { primary_muscles?: string[]; secondary_muscles?: string[] }
    return [key(e.name), { primary: primary_muscles ?? [], secondary: secondary_muscles ?? [] }] as [string, Worked]
  }),
  ...Object.entries(exerciseIndex).map(([name, [, primary, , , secondary]]) => [key(name), { primary, secondary }] as [string, Worked])])

export const exerciseMuscles = (name: string): Worked => BY_NAME.get(key(name)) ?? { primary: [], secondary: [] }

export type MuscleShare = { muscle: string; percent: number }

/** A day's muscles and their share of the work: a set counts 1 for the main muscles and ½ for the helpers (as in /api/muscles/week). */
export function dayMuscles(day: ProgramDay): Worked & { shares: MuscleShare[]; unknown: number } {
  const load = new Map<string, number>(), main = new Set<string>()
  let unknown = 0
  for (const e of day.exercises) {
    const { primary, secondary } = exerciseMuscles(e.name)
    if (!primary.length && !secondary.length) unknown++
    for (const m of primary) { main.add(m); load.set(m, (load.get(m) ?? 0) + e.sets) }
    for (const m of secondary) load.set(m, (load.get(m) ?? 0) + e.sets / 2)
  }
  const total = [...load.values()].reduce((a, b) => a + b, 0)
  const exact = [...load].map(([muscle, sets]) => ({ muscle, value: total ? sets / total * 100 : 0 })).sort((a, b) => b.value - a.value)
  // whole percents that still add up to 100: the largest remainders get the missing points
  const missing = Math.round(exact.reduce((sum, x) => sum + x.value % 1, 0))
  const up = new Set([...exact].sort((a, b) => b.value % 1 - a.value % 1).slice(0, missing))
  return {
    primary: [...main], secondary: [...load.keys()].filter((m) => !main.has(m)), unknown,
    shares: exact.map((x) => ({ muscle: x.muscle, percent: Math.floor(x.value) + (up.has(x) ? 1 : 0) })),
  }
}
