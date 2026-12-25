import { useEffect, useState } from 'react'
import { api } from './telegram'
import type { ProgramDay } from './types'

export type Feedback = { exercise_id: number; code: string; message: string; next_target?: { weight_kg?: number; weights_kg?: number[]; reps: number[] } | null; workload?:{recent_sets:number;previous_sets:number;recent_sessions:number;previous_sessions:number;planned_sets:number} }

export default function TrainingFeedback({ programId, day, revision }: {
  programId: number; day: ProgramDay; revision?: number
}) {
  const path = `/api/programs/${programId}/days/${day.id}/feedback`
  const [result, setResult] = useState<{ key: string; rows: Feedback[] | null }>()
  const key = `${path}:${revision ?? ''}`
  useEffect(() => {
    let active = true
    api<Feedback[]>(path).then(rows => { if (active) setResult({ key, rows }) })
      .catch(() => { if (active) setResult({ key, rows: null }) })
    return () => { active = false }
  }, [key, path])
  if (result?.key !== key) return null
  if (!result.rows) return <p className="sub">Подсказки по журналу пока недоступны.</p>
  const names = new Map(day.exercises.map(e => [e.exercise_id, e.name]))
  return <details className="training-intent"><summary>Подсказки по прошлым тренировкам</summary>
    {result.rows.length ? <ul>{result.rows.map(row =>
      <li key={row.exercise_id}><strong>{names.get(row.exercise_id)}</strong>: {row.message}{row.next_target && (row.next_target.weights_kg || !["ready", "hard", "below_range", "recovery"].includes(row.code)) && <> Цель на подходы: {row.next_target.reps.join(" / ")} повт.{row.next_target.weights_kg ? ` при ${row.next_target.weights_kg.join(" / ")} кг по подходам` : (row.next_target.weight_kg ?? 0) > 0 && ` при ${row.next_target.weight_kg} кг`}</>}{row.workload&&<p className="sub">Записано за 7 дней: {row.workload.recent_sets} подх. · за предыдущие 7: {row.workload.previous_sets} · сегодня по плану: {row.workload.planned_sets}</p>}</li>
    )}</ul> : <p className="sub">Для этого дня пока нет сравнимых назначений.</p>}
  </details>
}
