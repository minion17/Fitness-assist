// Morning check-in on Home: how they slept and how much energy there is. After a few weeks the server finds a pattern
// ("в дни после сна 7+ часов ты съедаешь на 300 ккал меньше") and the card shows it once answered.
import { useEffect, useState } from 'react'
import { haptic } from './haptics'
import { api, postJson } from './telegram'
import { isLocalSleepDev, SleepDiaryEditor } from './SleepDiary'

type State = { sleep: number | null; quality: number | null; energy: number | null; insight: string | null }
const QUESTIONS = [
  { field: 'sleep', title: 'Как', accent: 'спалось?', choices: ['<6 ч', '6–7 ч', '7–8 ч', '8+ ч'] },
  { field: 'quality', title: 'Каким был', accent: 'сон?', choices: ['Плохой', 'Нормальный', 'Крепкий'] },
  { field: 'energy', title: 'Сколько', accent: 'сил?', choices: ['Мало', 'Нормально', 'Много'] },
] as const

function MorningSky({ sunrise }: { sunrise: boolean }) {
  return (
    <svg className="checkin-sky" viewBox="0 0 148 80" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
      <ellipse cx="82" cy="41" rx="63" ry="22" transform="rotate(-19 82 41)" opacity=".3" />
      <circle cx="82" cy="40" r="35" opacity=".16" strokeDasharray="2 5" />
      <g className="checkin-light" strokeWidth="2">
        {sunrise ? <path d="M59 49a23 23 0 0 1 46 0ZM82 13v6M56 23l5 5m47-5-5 5M50 49h64M62 56h40m-31 7h22" />
          : <path d="M87 16a24 24 0 1 0 18 32A21 21 0 0 1 87 16Z" />}
      </g>
      <g fill="currentColor" stroke="none">
        <path className="checkin-star" d="M108 13l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z" />
        <path d="M38 27l1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5Z" />
        <circle cx="121" cy="51" r="2" /><circle cx="52" cy="62" r="1.5" /><circle cx="18" cy="49" r="1" />
      </g>
    </svg>
  )
}

export default function Checkin() {
  const [hour] = useState(() => new Date().getHours())
  const [s, setS] = useState<State | null>(null)
  const [closed, setClosed] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)
  const dev = isLocalSleepDev()
  const refresh = () => api<State>('/api/checkin').then(r => r && setS(r)).catch(() => {})
  const morning = hour >= 5 && hour < 12
  useEffect(() => {
    if (morning || dev) api<State>('/api/checkin').then((r) => r && setS(r)).catch(() => {})
  }, [morning, dev])
  const quickVisible = morning && s && !closed && !(s.sleep && s.quality && s.energy && !s.insight)
  if (!quickVisible && !dev) return null

  const send = (body: Partial<State>) => {
    haptic('select')
    if (!s) return
    setS({ ...s, ...body })
    api<State>('/api/checkin', postJson(body)).then((r) => r && setS(r)).catch(() => {})
  }
  const step = quickVisible && s ? QUESTIONS.findIndex(q => !s[q.field]) : -1
  const question = QUESTIONS[step]
  return (
    <section className="card checkin" aria-label="Утренний вопрос">
      {quickVisible && question ? <>
        <div className="checkin-head">
          <div>
            <div className="checkin-kicker">Утро <span>{step + 1} / {QUESTIONS.length}</span>
              <span className="checkin-steps" aria-hidden="true">{QUESTIONS.map((q, i) =>
                <i key={q.field} className={i <= step ? 'lit' : undefined} />)}</span>
            </div>
            <h2 aria-live="polite">{question.title} <em>{question.accent}</em></h2>
          </div>
          <MorningSky sunrise={question.field === 'energy'} />
        </div>
        <div className={`checkin-row${question.field === 'sleep' ? ' checkin-durations' : ''}`} key={question.field}>
          {question.choices.map((label, i) => (
            <button key={label} type="button" onClick={() => send({ [question.field]: i + 1 })}>
              {question.field === 'sleep' ? <><span className="checkin-duration-number">{label.split(' ')[0]}</span>{' '}<span className="checkin-duration-unit">ч</span></> : label}
            </button>
          ))}
        </div>
      </> : quickVisible && s?.insight ? <>
        <div className="card-head"><h2>Наблюдение</h2><button className="link" aria-label="Скрыть" onClick={() => setClosed(true)}>✕</button></div>
        <p>{s?.insight}</p>
      </> : dev ? <div className="checkin-head"><div><div className="checkin-kicker">ВОССТАНОВЛЕНИЕ</div><h2>Мой <em>сон</em></h2></div><MorningSky sunrise={false}/></div> : null}
      {dev && <button type="button" className="link sleep-details-link" onClick={()=>setDetailOpen(true)}>{quickVisible ? 'Записать сон подробнее →' : 'Открыть дневник сна →'}</button>}
      {detailOpen && <SleepDiaryEditor onClose={()=>setDetailOpen(false)} onSaved={refresh}/>}
    </section>
  )
}
