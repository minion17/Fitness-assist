import type { ReactNode } from 'react'
import MuscleMap from './MuscleMap'
import { repsLabel } from './reps'
import type { PlannedExercise } from './types'
import './ExercisePoster.css'

export function ExercisePlan({ exercise }: { exercise: PlannedExercise }) {
  const timed = exercise.unit === 'seconds' || /сек/i.test(exercise.reps)
  return <dl className="exercise-plan-stats">
    <div><dt>Подходы</dt><dd>{exercise.sets}</dd></div>
    <div><dt>{timed ? 'Секунды' : 'Повторы'}</dt><dd>{repsLabel(exercise.reps).replace(/\s*сек(?:унд[аы]?)?\.?$/i, '')}</dd></div>
    <div><dt>Отдых</dt><dd>{exercise.rest_seconds} с</dd></div>
  </dl>
}

export function ExerciseMuscles({ primary, secondary = [], children }: {
  primary: string[]; secondary?: string[]; children: ReactNode
}) {
  return <section className="exercise-muscles">
    {(primary.length > 0 || secondary.length > 0) && <MuscleMap primary={primary} secondary={secondary} mini />}
    <div className="exercise-muscles-copy"><h3>Работают мышцы</h3>{children}</div>
  </section>
}

export function ExerciseSteps({ text, title = 'Как выполнять' }: { text?: string | null; title?: string }) {
  const steps = text?.trim().split(/\n+|(?<=[.!?])\s+(?=[А-ЯЁA-Z])/).filter(Boolean)
  if (!steps?.length) return null
  return <section className="exercise-technique">
    <h3>{title}</h3>
    <ol>{steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
  </section>
}

export function ExerciseNote({ text }: { text?: string | null }) {
  return text ? <aside className="exercise-note"><h3>Рекомендации</h3><p>{text}</p></aside> : null
}
