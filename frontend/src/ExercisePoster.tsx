import type { ReactNode } from 'react'
import MuscleMap from './MuscleMap'
import { repsLabel } from './reps'
import type { PlannedExercise } from './types'
import { MUSCLES, type Muscle } from './muscles'
import './ExercisePoster.css'

export function ExercisePlan({ exercise }: { exercise: PlannedExercise }) {
  const timed = exercise.unit === 'seconds' || /сек/i.test(exercise.reps)
  return <dl className="exercise-plan-stats">
    <div><dt>Подходы</dt><dd>{exercise.sets}</dd></div>
    <div><dt>{timed ? 'Секунды' : 'Повторы'}</dt><dd>{repsLabel(exercise.reps).replace(/\s*сек(?:унд[аы]?)?\.?$/i, '')}</dd></div>
    <div><dt>Отдых</dt><dd>{exercise.rest_seconds} с</dd></div>
  </dl>
}

export function ExerciseMuscles({ primary, secondary = [], children, showRoles = false }: {
  primary: string[]; secondary?: string[]; children: ReactNode; showRoles?: boolean
}) {
  const main=[...new Set(primary)]
  const assist=[...new Set(secondary)].filter(m=>!main.includes(m))
  const roles=[{label:'Основные',muscles:main,kind:'primary'},{label:'Дополнительные',muscles:assist,kind:'secondary'}].filter(r=>r.muscles.length)
  return <section className="exercise-muscles">
    {(primary.length > 0 || secondary.length > 0) && <MuscleMap primary={main} secondary={assist} mini />}
    <div className="exercise-muscles-copy"><h3>Работают мышцы</h3>
      {showRoles && roles.length ? <div className="exercise-muscle-roles" role="group" aria-label="Роль мышц">
        {roles.map(role=><div key={role.kind} className={`exercise-muscle-role ${role.kind}`}>
          <b>{role.label}</b>
          <div className="exercise-muscle-role-names">{role.muscles.map(m=><span key={m}><i aria-hidden="true"/>{MUSCLES[m as Muscle]??m}</span>)}</div>
        </div>)}
        <small>Доля нагрузки не измерена.</small>
      </div> : children}
    </div>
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
  return text?.trim() ? <aside className="exercise-note"><h3>Рекомендации</h3><p>{text.trim()}</p></aside> : null
}
