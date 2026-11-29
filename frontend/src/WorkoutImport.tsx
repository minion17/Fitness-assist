// Bring workout history over from another app's CSV export (Strong, Hevy, FORM.): progress and «в прошлый раз» carry on.
import { useRef, useState } from 'react'
import { api, postJson } from './telegram'

type Result = { workouts: number; sets: number; skipped_workouts: number; matched: number; new_exercises: string[] }

export default function WorkoutImport({ onDone }: { onDone: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  async function upload(f: File | undefined) {
    if (!f) return
    setError(''); setResult(null); setBusy(true)
    try {
      if (f.size > 3_000_000) throw new Error('Файл больше 3 МБ — раздели его на части')
      const r = await api<Result>('/api/import/workouts', postJson({ csv: await f.text() }))
      if (r) { setResult(r); onDone() }
    } catch (e) { setError(e instanceof Error && e.message ? e.message : 'Не получилось прочитать файл') }
    finally { setBusy(false); if (file.current) file.current.value = '' }
  }
  return (
    <div className="workout-import">
      <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => upload(e.target.files?.[0])} aria-label="CSV-файл с тренировками" />
      <button className="link" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Загружаем…' : 'Перенести историю из Strong, Hevy или FORM. (CSV)'}</button>
      {result && <p className="sub" role="status">
        {result.workouts ? `Перенесли ${result.workouts} трен., ${result.sets} подходов.` : 'Новых тренировок в файле нет.'}
        {result.skipped_workouts > 0 && ` Уже были: ${result.skipped_workouts}.`}
        {result.new_exercises.length > 0 && ` Не нашли у нас и добавили как свои: ${result.new_exercises.slice(0, 5).join(', ')}${result.new_exercises.length > 5 ? ` и ещё ${result.new_exercises.length - 5}` : ''}.`}
      </p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
