import type { Feedback } from './TrainingFeedback'

type EditableSet = { weight: string; reps: string; saved: boolean }
type ExerciseSlot = { exercise_id: number; planned_weights?: (number | null)[] | null }

/** Apply only to untouched slots and never modify a saved or explicitly planned set. */
export function fillTrainingTargets<T extends EditableSet>(
  original: T[][], exercises: ExerciseSlot[], rows: Feedback[], changed: ReadonlySet<string>, useAdaptiveStarter = false, replaceProvenAutomatic = false,
): T[][] {
  const byExercise = new Map(rows.map(r => [r.exercise_id, r]))
  return original.map((sets, i) => {
    const exercise = exercises[i]
    const row = byExercise.get(exercise.exercise_id)
    const target = row?.next_target
    const reset = useAdaptiveStarter && !target && ['return','hard','below_range','insufficient','calibration','recovery','sleep_hold','phase_transition','review_required','bodyweight_unknown','recent_hard_hold','weekly_recovery_hold','cardio_hold','phase_hold','hold','ready','more_reps','maintain','review_stall'].includes(row?.code ?? '')
    if (!reset && (!target || target.reps.length !== sets.length || (target.weights_kg && target.weights_kg.length !== sets.length))) return sets
    return sets.map((s,j) => {
      const starter = exercise.planned_weights?.[j]
      const mayReplace = !s.saved && !changed.has(`${i}:${j}`) && (useAdaptiveStarter
        ? (replaceProvenAutomatic || s.weight === (starter == null ? '' : String(starter)))
        : s.weight === '' && starter == null)
      if (!mayReplace) return s
      if (reset) return s.weight === '' ? s : {...s, weight:''}
      if (!target) return s
      const weight=target.weights_kg?.[j] ?? target.weight_kg
      if (typeof weight!=='number' || !Number.isFinite(weight) || weight<0 || weight>500) return s
      return {...s, reps:String(target.reps[j]), weight:weight ? String(weight) : ''}
    })
  })
}
