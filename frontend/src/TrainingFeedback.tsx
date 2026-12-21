import { useEffect, useState } from 'react'
import { api } from './telegram'
import type { ProgramDay } from './types'

type Feedback = { exercise_id: number; code: string; message: string }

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
      <li key={row.exercise_id}><strong>{names.get(row.exercise_id)}</strong>: {row.message}</li>
    )}</ul> : <p className="sub">Для этого дня пока нет сравнимых назначений.</p>}
  </details>
}
