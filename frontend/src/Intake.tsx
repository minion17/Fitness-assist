// Profile: the extended questionnaire for a coach (sports history, health, analyses, lifestyle). Saved on the server
// (health data: needs the health consent), turned into a PDF by the bot (backend/bot/intake.py).
import { useEffect, useState } from 'react'
import { api, ApiError, postJson, putJson } from './telegram'
import { Sheet } from './ui'

type Sport = { sport: string; period: string; note: string }
type Analysis = { name: string; value: string; date: string }
type Form = {
  sports: Sport[]; break_since: string | null; per_week: number | null; place: string | null; equipment: string; goals: string
  conditions: string[]; injuries: string; meds: string; contraindications: string; doctor_ok: string | null
  analyses: Analysis[]; analyses_note: string
  work: string | null; sleep_hours: number | null; smoking: string | null; alcohol: string | null; diet: string; share_with_coach: boolean
}
type Loaded = { health_consent: boolean; data: Form | null }

const EMPTY: Form = { sports: [], break_since: null, per_week: null, place: null, equipment: '', goals: '', conditions: [], injuries: '', meds: '', contraindications: '',
  doctor_ok: null, analyses: [], analyses_note: '', work: null, sleep_hours: null, smoking: null, alcohol: null, diet: '', share_with_coach: false }

const CONDITIONS: [string, string][] = [['heart', 'Сердце и сосуды'], ['pressure', 'Давление'], ['diabetes', 'Диабет или сахар'], ['thyroid', 'Щитовидная железа'], ['asthma', 'Астма и лёгкие'],
  ['joints', 'Суставы'], ['spine', 'Позвоночник'], ['gi', 'Желудок и кишечник'], ['kidney', 'Почки'], ['other', 'Другое']]
const BREAK: [string, string][] = [['never', 'Не занимался(ась)'], ['now', 'Занимаюсь сейчас'], ['m1', 'Перерыв до месяца'], ['m6', '1–6 месяцев'], ['y1', '6–12 месяцев'], ['y1p', 'Больше года']]
const PLACE: [string, string][] = [['gym', 'Зал'], ['home', 'Дома'], ['outdoor', 'Улица'], ['mixed', 'По-разному']]
const DOCTOR: [string, string][] = [['yes', 'Да, врач разрешил'], ['no', 'Не обращался(ась)'], ['unknown', 'Не знаю']]
const WORK: [string, string][] = [['sedentary', 'Сидячая'], ['mixed', 'Смешанная'], ['active', 'На ногах или физическая']]
const SMOKING: [string, string][] = [['no', 'Не курю'], ['yes', 'Курю'], ['quit', 'Бросил(а)']]
const ALCOHOL: [string, string][] = [['no', 'Не пью'], ['rare', 'Редко'], ['regular', 'Регулярно']]
const PRESETS = ['Глюкоза', 'Холестерин общий', 'Гемоглобин', 'Ферритин', 'ТТГ', 'Витамин D', 'Витамин B12', 'Креатинин']

function Choice({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <div className="intake-field">
      <span className="intake-label">{label}</span>
      <div className="habit-chips" role="group" aria-label={label}>
        {options.map(([k, t]) => <button key={k} type="button" className="habit-chip" aria-pressed={value === k} onClick={() => onChange(value === k ? null : k)}>{t}</button>)}
      </div>
    </div>
  )
}

function Text({ label, value, onChange, max, rows = 2, placeholder }: { label: string; value: string; onChange: (v: string) => void; max: number; rows?: number; placeholder?: string }) {
  return (
    <label className="intake-field"><span className="intake-label">{label}</span>
      <textarea rows={rows} maxLength={max} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></label>
  )
}

export default function IntakeSheet({ onClose }: { onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'sent'>('idle')
  const [error, setError] = useState('')
  useEffect(() => { api<Loaded>('/api/intake').then((r) => { if (r) { setLoaded(r); if (r.data) setForm({ ...EMPTY, ...r.data }) } }).catch(() => setError('Не загрузилось. Проверь интернет')) }, [])
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setState('idle') }

  async function allow() {
    try { await api('/api/consent', postJson({ health: true })); setLoaded((l) => l && { ...l, health_consent: true }) } catch { setError('Не получилось включить согласие. Попробуй ещё раз') }
  }
  async function save(then?: 'pdf') {
    setState('busy'); setError('')
    try {
      await api('/api/intake', putJson(form))
      if (then === 'pdf') { await api('/api/intake/pdf', postJson({})); setState('sent') } else setState('saved')
    } catch (e) { setError(e instanceof ApiError && e.message ? e.message : 'Не получилось. Попробуй ещё раз'); setState('idle') }
  }

  return (
    <Sheet smooth title="Анкета для тренера" heading={<>Анкета <em>для тренера</em></>} onClose={onClose} className="intake-sheet">
      {!loaded && !error && <p className="sub">Загружаем…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {loaded && !loaded.health_consent && (
        <div className="intake-consent">
          <p>В анкете есть данные о здоровье: противопоказания, травмы, анализы. Для их хранения нужно отдельное согласие. Его можно отозвать в любой момент в профиле, тогда анкета удалится.</p>
          <button className="btn" onClick={allow}>Разрешить и заполнить</button>
        </div>
      )}
      {loaded?.health_consent && (
        <div className="intake-form">
          <p className="sub">Чем полнее анкета, тем точнее программа. Всё необязательно: пропускай, чего не знаешь.</p>

          <section className="intake-section">
            <h3><span aria-hidden="true">01</span>Спортивный опыт</h3>
            {form.sports.map((s, i) => (
              <div key={i} className="intake-row">
                <input aria-label="Вид спорта" placeholder="Чем занимался(ась)" maxLength={60} value={s.sport} onChange={(e) => set('sports', form.sports.map((x, j) => j === i ? { ...x, sport: e.target.value } : x))} />
                <input aria-label="Когда" placeholder="Когда, например 2015–2019" maxLength={30} value={s.period} onChange={(e) => set('sports', form.sports.map((x, j) => j === i ? { ...x, period: e.target.value } : x))} />
                <input aria-label="Уровень и заметки" placeholder="Уровень, разряд, заметки" maxLength={120} value={s.note} onChange={(e) => set('sports', form.sports.map((x, j) => j === i ? { ...x, note: e.target.value } : x))} />
                <button type="button" className="link" onClick={() => set('sports', form.sports.filter((_, j) => j !== i))}>Убрать</button>
              </div>
            ))}
            {form.sports.length < 8 && <button type="button" className="btn btn-ghost" onClick={() => set('sports', [...form.sports, { sport: '', period: '', note: '' }])}>+ Добавить вид спорта</button>}
            <Choice label="Регулярные тренировки" options={BREAK} value={form.break_since} onChange={(v) => set('break_since', v)} />
            <label className="intake-field"><span className="intake-label">Тренировок в неделю сейчас</span>
              <input type="number" inputMode="numeric" min={0} max={14} value={form.per_week ?? ''} onChange={(e) => set('per_week', e.target.value === '' ? null : Math.max(0, Math.min(14, Number(e.target.value))))} /></label>
            <Choice label="Где занимаешься" options={PLACE} value={form.place} onChange={(v) => set('place', v)} />
            <Text label="Инвентарь" value={form.equipment} max={200} rows={1} placeholder="Гантели, турник, эспандеры…" onChange={(v) => set('equipment', v)} />
            <Text label="Цели и пожелания" value={form.goals} max={600} placeholder="Чего хочешь достичь и к какому сроку" onChange={(v) => set('goals', v)} />
          </section>
          <section className="intake-section">
            <h3><span aria-hidden="true">02</span>Здоровье</h3>
            <div className="intake-field"><span className="intake-label">Есть ли проблемы с</span>
              <div className="habit-chips" role="group" aria-label="Состояния">
                {CONDITIONS.map(([k, t]) => <button key={k} type="button" className="habit-chip" aria-pressed={form.conditions.includes(k)}
                  onClick={() => set('conditions', form.conditions.includes(k) ? form.conditions.filter((c) => c !== k) : [...form.conditions, k])}>{t}</button>)}
              </div></div>
            <Text label="Травмы и операции" value={form.injuries} max={600} onChange={(v) => set('injuries', v)} />
            <Text label="Принимаемые лекарства" value={form.meds} max={400} onChange={(v) => set('meds', v)} />
            <Text label="Противопоказания и ограничения" value={form.contraindications} max={600} placeholder="Что запретил врач или что болит при нагрузке" onChange={(v) => set('contraindications', v)} />
            <Choice label="Врач разрешил тренироваться" options={DOCTOR} value={form.doctor_ok} onChange={(v) => set('doctor_ok', v)} />
          </section>
          <section className="intake-section">
            <h3><span aria-hidden="true">03</span>Анализы</h3>
            {form.analyses.map((a, i) => (
              <div key={i} className="intake-row">
                <input aria-label="Показатель" list="intake-presets" placeholder="Показатель" maxLength={60} value={a.name} onChange={(e) => set('analyses', form.analyses.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
                <input aria-label="Значение" placeholder="Значение, например 5,4 ммоль/л" maxLength={40} value={a.value} onChange={(e) => set('analyses', form.analyses.map((x, j) => j === i ? { ...x, value: e.target.value } : x))} />
                <input aria-label="Дата анализа" placeholder="Дата" maxLength={20} value={a.date} onChange={(e) => set('analyses', form.analyses.map((x, j) => j === i ? { ...x, date: e.target.value } : x))} />
                <button type="button" className="link" onClick={() => set('analyses', form.analyses.filter((_, j) => j !== i))}>Убрать</button>
              </div>
            ))}
            <datalist id="intake-presets">{PRESETS.map((p) => <option key={p} value={p} />)}</datalist>
            {form.analyses.length < 20 && <button type="button" className="btn btn-ghost" onClick={() => set('analyses', [...form.analyses, { name: '', value: '', date: '' }])}>+ Добавить анализ</button>}
            <Text label="Комментарий к анализам" value={form.analyses_note} max={600} onChange={(v) => set('analyses_note', v)} />
          </section>
          <section className="intake-section">
            <h3><span aria-hidden="true">04</span>Образ жизни</h3>
            <Choice label="Работа" options={WORK} value={form.work} onChange={(v) => set('work', v)} />
            <label className="intake-field"><span className="intake-label">Сколько спишь, часов</span>
              <input type="number" inputMode="decimal" step={0.5} min={2} max={14} value={form.sleep_hours ?? ''} onChange={(e) => set('sleep_hours', e.target.value === '' ? null : Number(e.target.value))} /></label>
            <Choice label="Курение" options={SMOKING} value={form.smoking} onChange={(v) => set('smoking', v)} />
            <Choice label="Алкоголь" options={ALCOHOL} value={form.alcohol} onChange={(v) => set('alcohol', v)} />
            <Text label="Питание: ограничения и привычки" value={form.diet} max={400} onChange={(v) => set('diet', v)} />
          </section>

          <label className="intake-share"><input type="checkbox" checked={form.share_with_coach} onChange={(e) => set('share_with_coach', e.target.checked)} />
            <span>Показать анкету моему тренеру (он сможет получить PDF)</span></label>

          {state === 'sent' ? <p className="xp-note">Готовим PDF. Через несколько секунд он будет в чате с ботом.</p> : state === 'saved' && <p className="sub pos" role="status">Сохранено</p>}
          <div className="intake-actions">
            <button className="btn" disabled={state === 'busy'} onClick={() => save()}>{state === 'busy' ? 'Сохраняем…' : 'Сохранить'}</button>
            <button className="btn btn-ghost" disabled={state === 'busy'} onClick={() => save('pdf')}>Сохранить и прислать PDF</button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
