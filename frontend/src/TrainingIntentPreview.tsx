import { useState, type FormEvent } from 'react'
import { api, postJson } from './telegram'
import type { ProgramDraft } from './ProgramBuilder'
import TrainingFocusFields, { EMPTY_FOCUS, checkTrainingFocus, trainingPayload, type TrainingIntake } from './TrainingFocusFields'

const GOALS = [
  ['lose_fat', 'Снизить долю жира'],
  ['gain_muscle', 'Набрать мышцы'],
  ['maintain', 'Поддерживать форму'],
  ['recompose', 'Снизить долю жира и набрать мышцы'],
] as const
const GEAR: [string, string[]][] = [
  ['Штанга', ['Штанга']], ['Стойки', ['Стойки']], ['Скамья', ['Скамья']], ['EZ-гриф', ['EZ-гриф']],
  ['Гантели', ['Гантели', 'Гантель']], ['Гиря', ['Гиря', 'Гири']],
  ['Турник', ['Турник']], ['Брусья', ['Брусья']], ['Резиновая петля', ['Резина']],
  ['Эспандер', ['Эспандер']], ['Блочный тренажёр', ['Блок']], ['Другие тренажёры', ['Тренажёр']],
]

type Preview = {
  goal_label: string
  cycle_weeks: number
  strength_target?: ProgramDraft["strength_target"]
  explanation: string
  days: { name: string; estimated_minutes: number; exercises: {
    exercise_id: number; name: string; sets: number; reps: string; rest_seconds: number; priority: boolean; planned_weights?: (number|null)[] | null; emphasis?: "work" | "light"; load_step_kg?: number | null
  }[] }[]
}

function gearConfirmed(priority: string) { return ['bench', 'squat', 'deadlift', 'powerlifting'].includes(priority) }

function defaultGoal(goal: string) {
  if (goal === 'fat_loss' || goal === 'weight_loss') return 'lose_fat'
  if (goal === 'muscle_gain' || goal === 'mass_gain') return 'gain_muscle'
  return 'maintain'
}

const EQUIPMENT_LABELS: Record<string,string> = {
  kettlebell:'Гиря', dumbbells:'Гантели', barbell:'Штанга', bench:'Скамья',
  cable_machine:'Блочный тренажёр', machine:'Другие тренажёры',
}
export default function TrainingIntentPreview({ profileGoal, initialIntake, profileEquipment, initiallyOpen, onSave }: {
  profileGoal: string; initiallyOpen?: boolean; initialIntake?: TrainingIntake | null; profileEquipment?: string[] | null
  onSave: (draft: ProgramDraft) => Promise<void>
}) {
  const [goal, setGoal] = useState(defaultGoal(profileGoal))
  const [intake, setIntake] = useState(initialIntake ?? EMPTY_FOCUS)
  const {priority} = intake
  const [weeks, setWeeks] = useState(8)
  const [step, setStep] = useState('')
  const barbell = gearConfirmed(priority)
  const [gear, setGear] = useState<string[]>(() => (profileEquipment ?? []).flatMap(k=>EQUIPMENT_LABELS[k] ? [EQUIPMENT_LABELS[k]] : []))
  const [result, setResult] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const clear = () => { setResult(null); setError('') }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    clear()
    const problem = checkTrainingFocus(intake)
    if (problem) { setError(problem); return }
    setLoading(true)
    try {
      const equipment = GEAR.flatMap(([label, names]) => gear.includes(label) ? names : [])
      const preview = await api<Preview>('/api/programs/generate/preview', postJson({ goal, priority, equipment, cycle_weeks: weeks,
        barbell_step_kg: barbell && gear.includes("Штанга") && step ? Number(step) : null,
        target_reps:intake.target_reps, target_weight_kg:intake.target_weight_kg ?? (intake.target_reps ? null : undefined),
        ...(Object.keys(trainingPayload(intake).benchmarks).length ? {benchmarks:trainingPayload(intake).benchmarks} : {}),
 }))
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
        training_intake: trainingPayload(intake),
        cycle_weeks: result.cycle_weeks,
        ...(result.strength_target ? { strength_target: result.strength_target } : {}),
        name: `Мой план · ${result.goal_label}`,
        days: result.days.map(d => ({ name: d.name, exercises: d.exercises.map(i => ({
          exercise_id: i.exercise_id, sets: i.sets, reps: i.reps, rest_seconds: i.rest_seconds, load_step_kg: i.load_step_kg,
          ...(i.planned_weights ? {planned_weights:i.planned_weights} : {}),
        })) })),
      })
      setResult(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не получилось сохранить')
    } finally { setSaving(false) }
  }

  return <details className="card training-intent" open={initiallyOpen || undefined}>
    <summary>Собрать адаптивную программу</summary>
    <p className="sub">Срок занятия, число дней и опыт берём из анкеты. Сначала посмотри план, затем можешь сохранить его отдельно</p>
    <form onSubmit={submit}>
      <fieldset disabled={loading || saving}>
        <label>Цель по форме<select value={goal} onChange={e => { setGoal(e.target.value); clear() }}>
          {GOALS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <TrainingFocusFields value={intake} onChange={next => { setIntake(next); clear() }} />
        <label>Длительность блока<select value={weeks} onChange={e => { setWeeks(Number(e.target.value)); clear() }}>
          {[4, 8, 12].map(n => <option key={n} value={n}>{n} {n === 4 ? "недели" : "недель"} по плану</option>)}
        </select></label>
        {barbell && gear.includes('Штанга') && <label>Минимальный шаг общего веса штанги
          <select value={step} onChange={e => { setStep(e.target.value); clear() }}>
            <option value="">Не знаю / без автоматического подбора веса</option>
            {[0.5, 1, 2, 2.5, 5].map(n => <option key={n} value={n}>{n} кг</option>)}
          </select>
        </label>}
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
      <p className="sub">{result.cycle_weeks} {result.cycle_weeks === 4 ? "недели" : "недель"} по плану. {result.explanation}</p>
      {result.days.map((d, index) => <details key={index}>
        <summary>{d.name} · ~{d.estimated_minutes} мин</summary>
        <ul>{d.exercises.map(i => <li key={i.exercise_id}>
          {i.priority ? <strong>{i.name}</strong> : i.name} · {i.sets} × {i.reps} {i.planned_weights?.[0] != null && ` · старт ${i.planned_weights[0].toLocaleString("ru-RU")} кг`} · отдых {i.rest_seconds} с{i.emphasis === "light" && " · лёгкий день"}
        </li>)}</ul>
      </details>)}
      <button type="button" className="btn" disabled={saving} onClick={save}>{saving ? 'Сохраняю…' : 'Сохранить новой программой'}</button>
    </section>}
  </details>
}
