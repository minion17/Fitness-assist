import { useEffect, useState } from 'react'
import { api } from './telegram'
import {Icon} from './icons'
import {Chevron} from './ui'
import './TrainingHistory.css'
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
  return <details className="training-history training-feedback">
    <summary className="training-history-toggle">
      <span className="training-history-icon"><Icon name="progress" size={19}/></span>
      <span className="training-history-title"><strong>Подсказки по прошлым тренировкам</strong><small>По твоим записям</small></span>
      {result.rows.length>0&&<b className="training-history-count">{result.rows.length}</b>}
      <span className="training-history-chevron"><Chevron dir="right"/></span>
    </summary>
    {result.rows.length ? <ul className="training-feedback-list">{result.rows.map(row =>
      <li key={row.exercise_id} className="training-feedback-item">
        <h3>{names.get(row.exercise_id)??'Упражнение'}</h3>
        <p>{row.message}</p>
        {row.next_target && (row.next_target.weights_kg || !["ready", "hard", "below_range", "recovery"].includes(row.code)) &&
          <div className="training-feedback-target">
            <Icon name="target" size={17}/><div><small>Цель на подходы</small><b>{row.next_target.reps.join(" / ")} повт.{row.next_target.weights_kg ? ` · ${row.next_target.weights_kg.join(" / ")} кг по подходам` : (row.next_target.weight_kg ?? 0) > 0 && ` · ${row.next_target.weight_kg} кг`}</b></div>
          </div>}
        {row.workload&&<div className="training-feedback-volume" role="group" aria-label="Подходы: записи и план">
          <span className="training-feedback-volume-title">Подходы</span>
          <div><b>{row.workload.recent_sets}</b><small>Последние 7 дн.</small></div>
          <div><b>{row.workload.previous_sets}</b><small>Предыдущие 7 дн.</small></div>
          <div className="training-feedback-plan"><b>{row.workload.planned_sets}</b><small>План сегодня</small></div>
        </div>}
      </li>
    )}</ul> : <p className="sub training-history-empty">Для этого дня пока нет сравнимых назначений.</p>}
  </details>
}
