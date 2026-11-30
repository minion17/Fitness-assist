// Programs for the browser preview and for a phone with no connection and no saved copy (App loads it when needed).
import programCatalog from '../../content/programs/programs.json'
import exerciseCatalog from '../../content/exercises/exercises.json'
import type { Program } from './types'

export const demoPrograms: Program[] = [{
  id: -1, name: 'Full Body для новичков', goal: 'ОФП', level: 'beginner', days_per_week: 3, description: null,
  days: [{
    id: -1, day_name: 'День 1: Все тело', day_order: 1, exercises: [
      { exercise_id: -1, name: 'Приседания со штангой', sets: 3, reps: '8-10', rest_seconds: 120, notes: null },
      { exercise_id: -2, name: 'Жим штанги лежа', sets: 3, reps: '8-10', rest_seconds: 120, notes: null },
      { exercise_id: -3, name: 'Планка', sets: 3, reps: '45-60 сек', rest_seconds: 60, notes: null },
    ],
  }],
}]


// The browser preview uses the same program data as the database seed.
const previewExercises = new Map(exerciseCatalog.map((exercise, index) => [exercise.name, -100000 - index]))
for (const [index, program] of programCatalog.slice(3).entries()) {
  demoPrograms.push({
    id: -100 - index, name: program.name, goal: program.goal, level: program.level,
    days_per_week: program.days_per_week, description: program.description,
    days: program.days.map((day, dayIndex) => ({
      id: -1000 - index * 10 - dayIndex, day_name: day.day_name, day_order: day.day_order,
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
