import { useState, type FormEvent } from 'react'
import { api, postJson } from './telegram'
import type { ProgramDraft } from './ProgramBuilder'
import './trainingIntentPreview.css'

const GOALS = [
  ['lose_fat', 'Снизить долю жира'],
  ['gain_muscle', 'Набрать мышцы'],
  ['maintain', 'Поддерживать форму'],
  ['recompose', 'Снизить долю жира и набрать мышцы'],
] as const
const PRIORITIES = [
  ['none', 'Без дополнительной цели'], ['bench', 'Увеличить жим'], ['powerlifting', 'Троеборье'],
  ['first_pullup', 'Первое подтягивание'], ['pullups', 'Больше подтягиваться'], ['dips', 'Прогресс на брусьях'],
] as const
const GEAR: [string, string[]][] = [
  ['Штанга', ['Штанга']], ['Стойки', ['Стойки']], ['Скамья', ['Скамья']], ['EZ-гриф', ['EZ-гриф']],
  ['Гантели', ['Гантели', 'Гантель']], ['Гиря', ['Гиря', 'Гири']],
  ['Турник', ['Турник']], ['Брусья', ['Брусья']], ['Резиновая петля', ['Резина']],
  ['Эспандер', ['Эспандер']], ['Блочный тренажёр', ['Блок']], ['Другие тренажёры', ['Тренажёр']],
]

type Preview = {
  goal_label: string
  explanation: string
  days: { name: string; estimated_minutes: number; exercises: {
    exercise_id: number; name: string; sets: number; reps: string; rest_seconds: number; priority: boolean
  }[] }[]
}

function defaultGoal(goal: string) {
  if (goal === 'fat_loss' || goal === 'weight_loss') return 'lose_fat'
  if (goal === 'muscle_gain' || goal === 'mass_gain') return 'gain_muscle'
  return 'maintain'
}

export default function TrainingIntentPreview({ profileGoal, onSave }: { profileGoal: string; onSave: (draft: ProgramDraft) => Promise<void> }) {
  const [goal, setGoal] = useState(defaultGoal(profileGoal))
  const [priority, setPriority] = useState('none')
  const [gear, setGear] = useState<string[]>([])
  const [result, setResult] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const clear = () => { setResult(null); setError('') }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    clear()
    setLoading(true)
    try {
      const equipment = GEAR.flatMap(([label, names]) => gear.includes(label) ? names : [])
      const preview = await api<Preview>('/api/programs/generate/preview', postJson({ goal, priority, equipment }))
      if (!preview) throw new Error('Войди, чтобы посмотреть план')
      setResult(preview)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не получилось собрать план')
    } finally { setLoading(false) }
  }

  async function save() {
    if (!result || saving) return
    setSaving(true); setError('')
    try {
      await onSave({
        adaptive: true,
        name: `Мой план · ${result.goal_label}`,
        days: result.days.map(d => ({ name: d.name, exercises: d.exercises.map(i => ({
          exercise_id: i.exercise_id, sets: i.sets, reps: i.reps, rest_seconds: i.rest_seconds,
        })) })),
      })
      setResult(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не получилось сохранить')
    } finally { setSaving(false) }
  }

  return <details className="card training-intent">
    <summary>Собрать под себя · тестовый подбор</summary>
    <p className="sub">Срок занятия, число дней и опыт берём из анкеты. Сначала посмотри план, затем можешь сохранить его отдельно</p>
    <form onSubmit={submit}>
      <fieldset disabled={loading || saving}>
        <label>Цель по форме<select value={goal} onChange={e => { setGoal(e.target.value); clear() }}>
          {GOALS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>Силовой приоритет<select value={priority} onChange={e => { setPriority(e.target.value); clear() }}>
          {PRIORITIES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <p>Отметь то, что действительно есть. Пустой список — только собственный вес</p>
        <div className="training-intent-gear">{GEAR.map(([label]) => <label key={label}>
          <input type="checkbox" checked={gear.includes(label)} onChange={e => {
            const checked = e.target.checked
            setGear(prev => checked ? [...prev, label] : prev.filter(item => item !== label))
            clear()
          }} />{label}
        </label>)}</div>
        <button className="btn" type="submit">{loading ? 'Собираю…' : 'Показать план'}</button>
      </fieldset>
    </form>
    {error && <p role="alert" className="error">{error}</p>}
    {result && <section aria-live="polite">
      <h3>{result.goal_label}</h3>
      <p className="sub">{result.explanation}</p>
      {result.days.map((d, index) => <details key={index}>
        <summary>{d.name} · ~{d.estimated_minutes} мин</summary>
        <ul>{d.exercises.map(i => <li key={i.exercise_id}>
          {i.priority ? <strong>{i.name}</strong> : i.name} · {i.sets} × {i.reps} · отдых {i.rest_seconds} с
        </li>)}</ul>
      </details>)}
      <button type="button" className="btn" disabled={saving} onClick={save}>{saving ? 'Сохраняю…' : 'Сохранить новой программой'}</button>
    </section>}
  </details>
}
