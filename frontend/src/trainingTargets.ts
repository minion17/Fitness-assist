import type { Feedback } from './TrainingFeedback'

type EditableSet = { weight: string; reps: string; saved: boolean }
type ExerciseSlot = { exercise_id: number; planned_weights?: (number | null)[] | null }

/** Apply only to untouched slots and never modify a saved or explicitly planned set. */
export function fillTrainingTargets<T extends EditableSet>(
  original: T[][], exercises: ExerciseSlot[], rows: Feedback[], changed: ReadonlySet<string>,
): T[][] {
  const byExercise = new Map(rows.map(r => [r.exercise_id, r.next_target]))
  return original.map((sets, i) => {
    const exercise = exercises[i]
    const target = byExercise.get(exercise.exercise_id)
    if (!target || target.reps.length !== sets.length) return sets
    return sets.map((s, j) => s.saved || s.weight !== '' || changed.has(`${i}:${j}`) ||
      exercise.planned_weights?.[j] != null ? s :
      { ...s, reps: String(target.reps[j]), weight: target.weight_kg ? String(target.weight_kg) : '' })
  })
}
