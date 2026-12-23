// Programs for the browser preview and for a phone with no connection and no saved copy (App loads it when needed).
import programCatalog from '../../content/programs/programs.json'
import exerciseCatalog from '../../content/exercises/exercises.json'
import translatedCatalog from '../../content/exercises/translated_exercises.json'
import type { Program } from './types'

export const demoPrograms: Program[] = []

// The browser preview uses the same program data as the database seed.
const previewExercises = new Map([...exerciseCatalog, ...translatedCatalog].map((exercise, index) => [exercise.name, -100000 - index]))
for (const [index, program] of programCatalog.entries()) {
  demoPrograms.push({
    id: index < 3 ? -1 - index : -100 - (index - 3), name: program.name, goal: program.goal, level: program.level,
    days_per_week: program.days_per_week, description: program.description,
    days: program.days.map((day, dayIndex) => ({
      id: index === 0 ? -1 - dayIndex : index < 3 ? -100 * index - dayIndex : -1000 - (index - 3) * 10 - dayIndex, day_name: day.day_name, day_order: day.day_order,
      exercises: day.exercises.map(exercise => ({
        exercise_id: previewExercises.get(exercise.name) ?? 0,
        name: exercise.name, sets: exercise.sets, reps: exercise.reps,
        rest_seconds: exercise.rest_seconds, notes: exercise.notes ?? null,
        unit: 'unit' in exercise && exercise.unit === 'seconds' ? 'seconds' : 'reps',
        superset: 'superset' in exercise ? exercise.superset : null,
      })),
    })),
  })
}
