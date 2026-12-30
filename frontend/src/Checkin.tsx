// Morning check-in on Home: how they slept and how much energy there is. After a few weeks the server finds a pattern
// ("в дни после сна 7+ часов ты съедаешь на 300 ккал меньше") and the card shows it once answered.
import { useEffect, useState } from 'react'
import { haptic } from './haptics'
import { api, postJson } from './telegram'
import { isLocalSleepDev, SleepDiaryEditor } from './SleepDiary'
import { Chevron } from './ui'
import {accountOwner} from './accountCache'
import {WINDOW_MS,promptEligible,startPromptWindow,getPromptWindow,type PromptWindow} from './sleepPromptWindow'

type State = { date?: string; complete?: boolean; completed_at?: string | null; sleep: number | null; quality: number | null; energy: number | null; insight: string | null }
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

export default function Checkin({onChanged}:{onChanged?:()=>void}={}) {
  const [now, setNow] = useState(Date.now)
  const [s, setS] = useState<State | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [windowState,setWindowState]=useState<{owner:number|null;value:PromptWindow}|null>(null)
  const [busy, setBusy] = useState(false)
  const [error,setError] = useState(false)
  const dev = isLocalSleepDev()
  const date = new Date(now), day = date.toLocaleDateString('sv-SE')
  const eligible=promptEligible(now)
  const owner=accountOwner()
  const promptEnd=windowState?.owner===owner&&windowState.value.day===day?windowState.value.endsAt:0
  const current=s&&(!s.date||s.date===day)?s:null
  const complete=!!current&&(current.complete===true||Boolean(current.sleep&&current.quality&&current.energy))
  const deadline=complete&&current?.completed_at?Date.parse(current.completed_at)+WINDOW_MS:0
  const grace=complete&&Number.isFinite(deadline)&&deadline>now
  const windowActive=promptEnd>now
  const startedInMorning=windowActive&&new Date(promptEnd-WINDOW_MS).getHours()<12
  const show=complete?grace:!!current&&windowActive
  const shouldFetch=eligible||windowActive
  const refresh = () => api<State>('/api/checkin').then(r => r && setS(r)).catch(() => {})
  useEffect(()=>{
    const start=()=>{const at=Date.now(),localDay=new Date(at).toLocaleDateString('sv-SE');if(document.visibilityState==='hidden')return;const value=promptEligible(at)?startPromptWindow(localDay,at,owner):getPromptWindow(localDay,owner);setWindowState(value?{owner,value}:null)}
    start();document.addEventListener('visibilitychange',start);window.addEventListener('focus',start)
    return()=>{document.removeEventListener('visibilitychange',start);window.removeEventListener('focus',start)}
  },[day,eligible,owner])
  useEffect(()=>{
    const sync=()=>setNow(Date.now())
    const timer=setInterval(sync,30_000)
    document.addEventListener('visibilitychange',sync);window.addEventListener('focus',sync)
    return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',sync);window.removeEventListener('focus',sync)}
  },[])
  const nextDeadline=complete?deadline:promptEnd
  useEffect(()=>{if(!Number.isFinite(nextDeadline)||nextDeadline<=now)return;const t=setTimeout(()=>setNow(Date.now()),Math.max(0,nextDeadline-Date.now()));return()=>clearTimeout(t)},[nextDeadline,now])
  useEffect(() => {
    if(!shouldFetch)return
    let live=true
    setS(null);setBusy(false);setError(false)
    api<State>('/api/checkin').then((r) => {if(live&&r)setS(r)}).catch(() => {})
    return()=>{live=false}
  }, [day,shouldFetch,owner])
  if (!show && !detailOpen) return null

  const send = async (body: Partial<State>) => {
    if(!current||busy)return
    haptic('select');setBusy(true);setError(false)
    try{ const r=await api<State>('/api/checkin', postJson(body));if(r){setS(r);if(r.complete)onChanged?.()}else setError(true) }catch{setError(true)}finally{setBusy(false)}
  }
  const step = !complete && current && startedInMorning ? QUESTIONS.findIndex(q => !current[q.field]) : -1
  const question = QUESTIONS[step]
  const compact = dev && !question && !complete
  return <>
    {show&&<section className={`card checkin${compact?' sleep-entry-compact':''}`} aria-label="Утренний вопрос">
      {question ? <>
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
            <button key={label} type="button" disabled={busy} onClick={() => send({ [question.field]: i + 1 })}>
              {question.field === 'sleep' ? <><span className="checkin-duration-number">{label.split(' ')[0]}</span>{' '}<span className="checkin-duration-unit">ч</span></> : label}
            </button>
          ))}
        </div>
      </> : complete ? <>
        <div className="checkin-head"><div><div className="checkin-kicker">ВОССТАНОВЛЕНИЕ</div><h2>Сон <em>записан</em></h2></div><MorningSky sunrise={false}/></div>
        {current?.insight&&<p>{current.insight}</p>}
      </> : compact && show ? <button type="button" className="checkin-head sleep-entry-button" aria-label="Открыть дневник сна" onClick={()=>setDetailOpen(true)}>
        <span className="sleep-entry-copy"><span className="checkin-kicker">ВОССТАНОВЛЕНИЕ</span><span className="sleep-entry-title">Мой <em>сон</em></span></span>
        <MorningSky sunrise={false}/><Chevron dir="right"/>
      </button> : null}
      {error&&<p role="alert" className="sub">Не удалось сохранить. Попробуй ещё раз.</p>}
      {dev && show && !compact && <button type="button" className="link sleep-details-link" onClick={()=>setDetailOpen(true)}>{complete?'Уточнить запись →':'Записать сон подробнее →'}</button>}
    </section>}
    {detailOpen && <SleepDiaryEditor onClose={()=>setDetailOpen(false)} onSaved={()=>{refresh();onChanged?.()}}/>}
  </>
}
