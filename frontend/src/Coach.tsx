// A coach sees a client's diary, workouts and weight because the client invited them (backend/api/coach.py).
// CoachAccess: the client's side (invite, who has access, end it). CoachClients: the coach's one screen for all clients.
import { useEffect, useState } from 'react'
import { haptic } from './haptics'
import { BarChart } from './charts'
import { api, postJson, tg } from './telegram'

type Coach = { id: number; name: string; since: string | null }
type Client = {
  id: number; link_id: number; name: string; days_logged: number; kcal: number | null; kcal_pct: number | null
  protein: number | null; protein_per_kg: number | null; workouts: number; weight: number | null; weight_change: number | null
  last_workout: string | null; flags: string[]
  goal?: string | null; trend?: number[]; last_seen_days?: number | null
  sleep_nights: number; sleep_hours: number | null; sleep_quality: number | null; energy: number | null
}
type Detail = Client & {
  intake?: boolean // the client shared their questionnaire

  targets: { calories: number; protein: number; fat: number; carbs: number } | null
  days: { date: string; kcal: number; protein: number; fat: number; carbs: number; water_ml: number; workouts: number; sleep: number | null; quality: number | null; energy_day: number | null }[]
  insight: string | null
  workouts: { date: string; title: string; minutes: number; sets: number; tonnage: number; effort: string | null; after?: boolean }[]
}

const n = (x: number) => x.toLocaleString('ru-RU')
const dm = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'numeric' })
const c1 = (x: number) => String(x).replace('.', ',')
const QUALITY = ['', 'плохо', 'так себе', 'крепко']
const SLEEP = ['', '<6 ч', '6–7', '7–8', '8+']
const ENERGY = ['', 'мало', 'норм', 'бодро']
const FACE = ['', '😣', '😐', '😴']
const dshort = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'numeric' })
const signed = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${String(Math.abs(x)).replace('.', ',')}`

export function CoachAccess() {
  const [coaches, setCoaches] = useState<Coach[] | null>(null)
  const [error, setError] = useState('')
  const load = () => api<Coach[]>('/api/coach/mine').then((r) => setCoaches(r ?? [])).catch(() => setCoaches([]))
  useEffect(() => { load() }, [])

  async function invite() {
    setError('')
    try {
      const r = await api<{ link: string | null }>('/api/coach/invite', { method: 'POST' })
      if (!r?.link) { setError('Бот пока не настроен. Попробуй позже'); return }
      haptic('success')
      const url = `https://t.me/share/url?url=${encodeURIComponent(r.link)}&text=${encodeURIComponent('Мой дневник питания и тренировки в Nextly')}`
      if (tg?.openTelegramLink) tg.openTelegramLink(url)
      else window.open(url, '_blank')
    } catch (e) { setError(e instanceof Error && e.message ? e.message : 'Не получилось. Попробуй ещё раз') }
  }
  async function end(c: Coach) {
    await api(`/api/coach/links/${c.id}`, { method: 'DELETE' }).catch(() => {})
    load()
  }

  return (
    <section className="card coach-card" aria-label="Тренер">
      <h2>Тренер</h2>
      <p className="sub">Тренер или диетолог увидит дневник, тренировки и вес, а по понедельникам получит сводку недели.</p>
      {coaches?.map((c) => (
        <div className="row" key={c.id}>
          <div className="row-main"><span className="row-title">{c.name}</span>{c.since && <small className="sub"> · с {new Date(c.since).toLocaleDateString('ru-RU')}</small>}</div>
          <button className="link danger" onClick={() => end(c)}>Закрыть доступ</button>
        </div>
      ))}
      <button className="btn btn-ghost" onClick={invite}>{coaches?.length ? 'Пригласить ещё одного' : 'Пригласить тренера'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

/** Which numbers are worth a coach's glance: 'bad' is orange, 'ok' is plain, null is no data. */
const tone = (bad: boolean) => (bad ? 'bad' : '')

function Metric({ label, value, sub, bad }: { label: string; value: string; sub?: string; bad?: boolean }) {
  return <div className={`coach-metric ${tone(!!bad)}`}><small>{label}</small><b>{value}</b>{sub && <i>{sub}</i>}</div>
}

const GOALS: Record<string, string> = { weight_loss: 'похудение', fat_loss: 'сушка', maintenance: 'поддержание', muscle_gain: 'набор мышц', mass_gain: 'набор массы' }
const SEEN = (d: number | null | undefined) => d == null ? 'за неделю не заходил(а)' : d === 0 ? 'активность сегодня' : d === 1 ? 'активность вчера' : `активность ${d} дн. назад`
// one thing the coach can say, for the first thing that needs attention
const ADVICE: [string, string][] = [
  ['дневник почти пустой', 'Напомни вести дневник: хватит записывать основные приёмы пищи.'],
  ['мало белка', 'Предложи добавить белок в каждый приём: творог, яйца, курица, рыба.'],
  ['плохой сон', 'Спроси про режим и вечерние привычки: сон влияет на аппетит и силу.'],
  ['мало спит', 'Обсуди время отбоя: цель 7–9 часов.'],
  ['без тренировок', 'Уточни, что мешает, и предложи короткую тренировку на 20–30 минут.'],
  ['сильно выше нормы', 'Посмотри, что даёт лишние калории: напитки, соусы, перекусы.'],
  ['сильно ниже нормы', 'Проверь, не слишком ли жёсткий дефицит: слабость и срывы это сигнал.'],
]

/** The week as seven small columns: food as a share of the norm (empty = nothing logged). */
function Trend({ values }: { values: number[] }) {
  return (
    <div className="coach-trend" role="img" aria-label="Питание по дням недели, % от нормы">
      {values.map((v, i) => <i key={i} className={v === 0 ? 'none' : v > 115 || v < 75 ? 'off' : 'ok'} style={{ height: `${Math.max(8, Math.min(100, v * 0.8))}%` }} title={v ? `${v} %` : 'нет записей'} />)}
    </div>
  )
}

function Metrics({ c }: { c: Client }) {
  return (
    <div className="coach-metrics">
      <Metric label="Питание" value={c.kcal_pct ? `${c.kcal_pct} %` : '—'} sub={`дневник ${c.days_logged}/7`} bad={c.days_logged <= 2 || (c.kcal_pct ?? 100) < 75 || (c.kcal_pct ?? 0) > 115} />
      <Metric label="Белок, г/кг" value={c.protein_per_kg ? c1(c.protein_per_kg) : '—'} sub={c.protein ? `${c.protein} г в день` : undefined} bad={c.flags.includes('мало белка')} />
      <Metric label="Тренировки" value={String(c.workouts)} sub="за неделю" bad={c.workouts === 0} />
      <Metric label="Сон" value={c.sleep_hours ? `${c1(c.sleep_hours)} ч` : '—'} sub={c.sleep_quality ? `качество: ${QUALITY[Math.round(c.sleep_quality)]}` : c.sleep_nights ? `${c.sleep_nights} ноч.` : 'нет ответов'} bad={c.flags.includes('мало спит') || c.flags.includes('плохой сон')} />
    </div>
  )
}

export function CoachClients() {
  const [clients, setClients] = useState<Client[] | null>(null)
  const [open, setOpen] = useState<Detail | null>(null)
  const [note, setNote] = useState('')
  const load = () => api<Client[]>('/api/coach/clients').then((r) => setClients(r ?? [])).catch(() => setClients([]))
  useEffect(() => { load() }, [])
  useEffect(() => { // ?open=coach (the bot's buttons): straight here
    if (new URLSearchParams(window.location.search).get('open') === 'coach') document.querySelector('.coach-clients')?.scrollIntoView()
  }, [clients])
  if (!clients?.length) return null

  if (open) return (
    <section className="card coach-clients coach-detail" aria-label={`Клиент ${open.name}`}>
      <div className="card-head"><h2>{open.name}</h2><button className="link" onClick={() => { setOpen(null); setNote('') }}>← Все клиенты</button></div>
      <p className="sub">Норма: {open.targets ? `${n(open.targets.calories)} ккал · Б ${open.targets.protein} · Ж ${open.targets.fat} · У ${open.targets.carbs} г` : 'анкета не заполнена'}
        {open.weight ? ` · вес ${c1(open.weight)} кг` : ''}{open.weight_change != null ? ` (${signed(open.weight_change)} за 2 нед.)` : ''}</p>
      {open.flags.length ? <div className="coach-attn"><b>Обратить внимание</b>{open.flags.map((f) => <i key={f} className="coach-flag">{f}</i>)}</div>
        : <p className="sub coach-ok">✓ За неделю всё в порядке</p>}
      <Metrics c={{ ...open, workouts: open.days.slice(-7).reduce((a, d) => a + d.workouts, 0) }} />
      <h3>Питание, ккал</h3>
      <BarChart data={open.days.map((d) => ({ date: d.date, value: d.kcal }))} color="var(--accent)" goal={open.targets?.calories} unit="ккал" height={110} />
      <h3>Сон</h3>
      <div className="coach-sleep" role="img" aria-label="Сон за 14 дней">
        {open.days.map((d) => (
          <span key={d.date} className={`coach-night q${d.quality ?? 0}${d.sleep ? '' : ' none'}`} title={`${dm(d.date)}: ${d.sleep ? `${SLEEP[d.sleep]}, ${d.quality ? QUALITY[d.quality] : 'качество не отмечено'}` : 'нет ответа'}`}>
            <b>{d.sleep ? SLEEP[d.sleep] : '·'}</b><small>{new Date(d.date + 'T12:00').getDate()}</small>
          </span>
        ))}
      </div>
      <p className="sub">Цвет — качество сна: зелёный крепкий, жёлтый так себе, красный плохой.{open.insight ? ` ${open.insight}` : ''}</p>
      <table className="coach-days">
        <thead><tr><th>День</th><th>Ккал</th><th>Б</th><th>Трен.</th><th>Сон</th><th>Энергия</th></tr></thead>
        <tbody>{[...open.days].reverse().map((d) => (
          <tr key={d.date} className={d.kcal ? '' : 'coach-day-empty'}>
            <td>{dshort(d.date)}</td><td>{d.kcal ? n(d.kcal) : '—'}</td><td>{d.kcal ? d.protein : ''}</td><td>{d.workouts || ''}</td>
            <td>{d.sleep ? `${SLEEP[d.sleep]} ${d.quality ? FACE[d.quality] : ''}` : ''}</td><td>{d.energy_day ? ENERGY[d.energy_day] : ''}</td>
          </tr>
        ))}</tbody>
      </table>
      <h3>Тренировки за 2 недели</h3>
      {open.workouts.length ? open.workouts.map((w, i) => (
        <div className="row" key={i}><div className="row-main"><span className="row-title">{w.title}</span>
          <small className="sub"> {dm(w.date)}, {w.minutes} мин, {w.sets} подх.{w.tonnage ? `, ${n(w.tonnage)} кг` : ''}{w.effort ? `, ${{ easy: 'легко', ok: 'нормально', hard: 'тяжело' }[w.effort] ?? ''}` : ''}{w.after ? ', записано после' : ''}</small></div></div>
      )) : <p className="sub">Не было.</p>}
      <button className="btn btn-ghost" onClick={() => { haptic('success'); api(`/api/coach/clients/${open.id}/report`, postJson({ days: 30 })).then(() => setNote('PDF-отчёт за 30 дней придёт тебе в чат с ботом')).catch(() => setNote('Не получилось. Попробуй ещё раз')) }}>PDF-отчёт за 30 дней</button>
      {open.intake && <button className="btn btn-ghost" onClick={() => { haptic('success'); api(`/api/coach/clients/${open.id}/intake/pdf`, postJson({})).then(() => setNote('Анкета клиента придёт тебе в чат с ботом')).catch(() => setNote('Не получилось. Попробуй ещё раз')) }}>Анкета клиента (PDF)</button>}
      {note && <p className="sub" role="status">{note}</p>}
      <button className="link danger" onClick={() => { api(`/api/coach/links/${open.link_id}`, { method: 'DELETE' }).then(() => { setOpen(null); load() }).catch(() => {}) }}>Убрать из клиентов</button>
    </section>
  )

  const needs = clients.filter((c) => c.flags.length).length
  return (
    <section className="card coach-clients" aria-label="Мои клиенты">
      <h2>Мои клиенты · {clients.length}</h2>
      <p className="sub">Последние 7 дней, столбики это питание по дням. {needs ? `Внимания требуют: ${needs}. Они сверху.` : 'Все в порядке.'}</p>
      {clients.map((c) => (
        <button key={c.id} className={`coach-client ${c.flags.length ? 'attn' : ''}`} onClick={() => api<Detail>(`/api/coach/clients/${c.id}`).then((d) => d && setOpen({ ...d, link_id: c.link_id }))}>
          <span className="coach-client-head"><b>{c.name}</b>
            {c.weight ? <small>{c1(c.weight)} кг{c.weight_change != null ? ` (${signed(c.weight_change)})` : ''}</small> : null}</span>
          <Metrics c={c} />
          <span className="coach-client-meta">{c.goal && GOALS[c.goal] ? `${GOALS[c.goal]} · ` : ''}{SEEN(c.last_seen_days)}</span>
          {c.trend && c.trend.length > 0 && <Trend values={c.trend} />}
          {c.flags.length > 0 && <span className="coach-flags">{c.flags.map((f) => <i key={f} className="coach-flag">{f}</i>)}</span>}
          {c.flags.length > 0 && <span className="coach-advice">{ADVICE.find(([f]) => c.flags.includes(f))?.[1]}</span>}
        </button>
      ))}
    </section>
  )
}
