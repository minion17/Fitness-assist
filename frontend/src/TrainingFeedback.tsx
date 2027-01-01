import { useEffect, useState } from 'react'
import { api } from './telegram'
import {Icon} from './icons'
import {Chevron} from './ui'
import './TrainingHistory.css'
import type { ProgramDay } from './types'

export type Feedback = { exercise_id: number; code: string; message: string; next_target?: { weight_kg?: number; weights_kg?: number[]; reps: number[] } | null; workload?:{recent_sets:number;previous_sets:number;recent_sessions:number;previous_sessions:number;planned_sets:number} }

// A prescribed starter/calibration is not an observed past workout. Workload
// counts include only actual recorded sets, not the planned dose.
const historicalCodes = new Set(['return','hard','below_range','more_reps','hold','bodyweight','bodyweight_unknown','recovery','review_stall','ready','maintain','less_assistance','skill_progression','recent_hard_hold','weekly_recovery_hold','phase_transition','assistance_unknown','support_unknown'])
const independentSafety = new Set(['review_required','sleep_hold','cardio_hold','phase_hold','recent_hard_hold','weekly_recovery_hold'])
export function hasRecordedFeedback(row:Feedback) {
  if ((row.workload?.recent_sets??0)+(row.workload?.previous_sets??0)>0) return true
  // Historical decisions can also refer to observations older than 14 days.
  return historicalCodes.has(row.code)
}
export function trainingSafetyMessage(row:Feedback) {
  if (independentSafety.has(row.code)) return row.message
  // The backend can append this current-cardio warning to a first-session row.
  const current = row.message.match(/(?:Учтено недавнее интенсивное кардио на ноги;|Сегодня отмечен короткий сон;)[^.]*\./g)
  return current?.join(' ')??null
}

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
  if (!result.rows) return null
  const recorded=result.rows.filter(hasRecordedFeedback)
  const safety=[...new Set(result.rows.map(trainingSafetyMessage).filter(Boolean))]
  if (!recorded.length&&!safety.length) return null
  const names = new Map(day.exercises.map(e => [e.exercise_id, e.name]))
  return <>
    {safety.length>0&&<aside className="training-safety" aria-label="Важное перед тренировкой"><h3>Перед тренировкой</h3>{safety.map((message,i)=><p key={i}>{message}</p>)}</aside>}
    {recorded.length>0&&<details className="training-history training-feedback">
    <summary className="training-history-toggle">
      <span className="training-history-icon"><Icon name="progress" size={19}/></span>
      <span className="training-history-title"><strong>Подсказки по прошлым тренировкам</strong><small>По твоим записям</small></span>
      <b className="training-history-count">{recorded.length}</b>
      <span className="training-history-chevron"><Chevron dir="right"/></span>
    </summary>
    <ul className="training-feedback-list">{recorded.map(row =>
      <li key={row.exercise_id} className="training-feedback-item">
        <h3>{names.get(row.exercise_id)??'Упражнение'}</h3>
        {trainingSafetyMessage(row)!==row.message&&<p>{row.message}</p>}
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
    )}</ul>
  </details>}
  </>
}
