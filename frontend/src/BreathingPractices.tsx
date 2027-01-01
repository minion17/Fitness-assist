import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useBack } from './back'
import './breathingPractices.css'
import './movementPoster.css'
import {mascotImage,readMascotSkin} from './mascotSkins'

// A guided, low-intensity wellness practice, not a medical intervention or a
// fitness metric. The cadence is optional: normal breathing always takes priority.
const MODES = [
  { id: 'natural', title: 'Свободный ритм', note: 'Понаблюдай за дыханием', seconds: 60, inhale: 0, exhale: 0 },
  { id: 'even', title: 'Ровное дыхание', note: 'Мягкий вдох и выдох 4 / 4', seconds: 120, inhale: 4, exhale: 4 },
  { id: 'exhale', title: 'Мягкий выдох', note: 'Вдох 4, выдох 6, если комфортно', seconds: 120, inhale: 4, exhale: 6 },
] as const

type Mode = (typeof MODES)[number]
type State = 'ready' | 'running' | 'paused' | 'finished'
const formatTime = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

export default function BreathingPractices({onBack}: {onBack:()=>void}) {
  const [mode, setMode] = useState<Mode>(MODES[0])
  const [state, setState] = useState<State>('ready')
  const [elapsed, setElapsed] = useState(0)
  const [origin, setOrigin] = useState(0)
  const playerRef=useRef<HTMLDivElement>(null)
  const session = useRef<{start:number;offset:number}|null>(null)
  const limit = mode.seconds * 1000
  const remaining = Math.max(0, Math.ceil((limit - elapsed) / 1000))
  const cycleMs = (mode.inhale + mode.exhale) * 1000
  const within = cycleMs ? Math.max(0, elapsed - origin) % cycleMs : 0
  const inhaling = cycleMs > 0 && within < mode.inhale * 1000
  const cue = state === 'finished' ? 'Практика завершена' : state === 'ready' ? 'Готов к практике' :
    state === 'paused' || !cycleMs ? 'Дыши естественно' : inhaling ? 'Вдох' : 'Выдох'
  const phase = state !== 'running' || !cycleMs ? 'rest' : inhaling ? 'in' : 'out'
  const [startLevel,setStartLevel]=useState(0)
  const eased=(t:number)=>(1-Math.cos(Math.PI*Math.max(0,Math.min(1,t))))/2
  const naturalLevel=.45+.15*Math.sin(elapsed/7000)
  const level=cycleMs ? inhaling ? (elapsed-origin<mode.inhale*1000?startLevel+(1-startLevel)*eased(within/(mode.inhale*1000)):eased(within/(mode.inhale*1000))) : 1-eased((within-mode.inhale*1000)/(mode.exhale*1000)) : naturalLevel
  const breathLevel=state==='ready'?0:level

  function reset() { session.current = null; setElapsed(0); setOrigin(0); setStartLevel(0); setState('ready') }
  function close() { reset(); onBack() }
  useBack(close)

  function begin() {
    if (document.hidden) return
    const offset = state === 'paused' ? elapsed : 0
    session.current = { start: performance.now(), offset }
    setStartLevel(state==='paused'?breathLevel:0); setElapsed(offset); setOrigin(offset); setState('running')
    if(state!=='paused')playerRef.current?.scrollIntoView?.({block:'start',behavior:'auto'})
  }
  function pause() {
    const active = session.current
    if (!active) return
    const next = Math.min(limit, Math.max(active.offset, active.offset + performance.now() - active.start))
    session.current = null
    setElapsed(next); setState(next >= limit ? 'finished' : 'paused')
  }
  useEffect(() => {
    if (state !== 'running') return
    const tick = () => {
      if (document.hidden) { pauseIfHidden(); return }
      const active = session.current
      if (!active) return
      const next = Math.min(limit, Math.max(active.offset, active.offset + performance.now() - active.start))
      setElapsed(next)
      if (next >= limit) { session.current = null; setState('finished') }
    }
    function pauseIfHidden() {
      if (document.hidden) {
        // If a webview throttled or froze its clock, do not credit time in the
        // background and do not resume until the user expressly chooses to.
        session.current = null
        setState('paused')
      }
    }
    function pageHide() { session.current = null; setState('paused') }
    const interval = window.setInterval(tick, 100)
    document.addEventListener('visibilitychange', pauseIfHidden)
    window.addEventListener('pagehide', pageHide)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', pauseIfHidden)
      window.removeEventListener('pagehide', pageHide)
    }
  }, [state, limit])

  return <section className="breathing-workspace" aria-label="Дыхательные практики">
    <div className="breathing-top"><span>NEXTLY / ВОССТАНОВЛЕНИЕ</span><button className="link" type="button" onClick={close}>Назад</button></div>
    <header className="breathing-intro movement-poster"><div className="movement-poster-copy"><span>МОМЕНТ ДЛЯ СЕБЯ</span><h1>Дыхательные <em>практики</em></h1><p>Сбавь темп. Дыши спокойно.</p></div><img className="movement-poster-nex" src={mascotImage(readMascotSkin(),"calm")} alt=""/></header>
    <div className="breathing-safety" role="note">Сядь удобно или ляг на сухую безопасную поверхность. Не в воде, не за рулём, не в холоде и не сразу после тяжёлой нагрузки. При головокружении, нехватке воздуха или дискомфорте остановись и вернись к естественному дыханию.</div>
    <div className="breathing-options"><h2>Выбери <em>свой ритм</em></h2>{MODES.map(item => <button key={item.id} className="breathing-option" type="button" aria-pressed={mode.id === item.id} disabled={state === 'running' || state === 'paused'} onClick={()=>{reset();setMode(item)}}><span className="breathing-option-dot" aria-hidden="true"/><span><strong>{item.title}</strong><small>{item.note}</small></span><b>{item.seconds/60} мин</b></button>)}</div>
    <div ref={playerRef} className="breathing-player" data-phase={phase} data-state={state} data-mode={mode.id} style={{'--breath-level':breathLevel} as CSSProperties}>
      <div className="breathing-player-head"><span>{mode.title}</span><span>{mode.seconds/60} МИН</span></div>
      <div className="breathing-orb-wrap" aria-hidden="true"><div className="breathing-orbit breathing-orbit-outer"/><div className="breathing-orbit breathing-orbit-inner"/><div className="breathing-orb"/><img className="breathing-orb-nex" src={mascotImage(readMascotSkin(),"calm")} alt=""/></div>
      <div className="breathing-count" role="timer" aria-label="Осталось времени">{formatTime(remaining)}</div>
      <div className="breathing-cue" role="status" aria-live="polite">{cue}</div>
      <div className="breathing-progress" role="progressbar" aria-label="Ход практики" aria-valuemin={0} aria-valuemax={mode.seconds} aria-valuenow={Math.floor(elapsed/1000)}><i style={{width:`${elapsed/limit*100}%`}}/></div>
      <p className="breathing-hint">{state === 'finished' ? 'Возвращайся к привычному ритму без спешки.' : state === 'paused' ? 'Сейчас можно просто дышать. Продолжи, когда будешь готов.' : 'Расслабь плечи. При желании положи ладонь на живот и почувствуй его лёгкое движение. Счёт необязателен: без усилий и задержек.'}</p>
      <div className="breathing-controls">
        {(state === 'ready' || state === 'finished') && <button className="movement-primary" type="button" onClick={begin}>{state === 'finished' ? 'Повторить' : 'Начать'}</button>}
        {(state === 'running' || state === 'paused') && <><button className="movement-primary" type="button" onClick={state === 'running' ? pause : begin}>{state === 'running' ? 'Пауза' : 'Продолжить'}</button><button type="button" className="movement-secondary" onClick={reset}>Остановить</button></>}
      </div>
    </div>
    <section className="breathing-explanation"><h2>Почему <em>это практикуют</em></h2><p>Медленное, комфортное дыхание может помочь расслабиться и снизить субъективное напряжение. Эти короткие сессии предназначены для знакомства с техникой, а не для лечения. Польза зависит от человека и регулярности.</p><details><summary>Что известно о техниках</summary><p>В исследовании со 100 здоровыми взрослыми обе практики медленного дыхания сопровождались снижением субъективного стресса за 12 недель. Преимущество удлинённого выдоха перед равным ритмом статистически не подтверждено. Поэтому выбирай удобный темп, а не самый длинный выдох.</p><p><strong>Метод Вима Хофа.</strong> Отдельные небольшие исследования показали интересные физиологические эффекты, однако доказательств пока недостаточно, в том числе из-за риска систематических ошибок. Интенсивная гипервентиляция и задержки дыхания могут вызвать головокружение или потерю сознания, поэтому такие сессии здесь не предусмотрены.</p></details><div className="breathing-sources"><span>Источники</span><a href="https://www.nhs.uk/mental-health/self-help/guides-tools-and-activities/breathing-exercises-for-stress/" target="_blank" rel="noreferrer noopener">NHS · комфортное дыхание</a><a href="https://pubmed.ncbi.nlm.nih.gov/36871835/" target="_blank" rel="noreferrer noopener">Исследование 2023 · равный и длинный выдох</a><a href="https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0286933" target="_blank" rel="noreferrer noopener">Обзор метода Вима Хофа · 2024</a><a href="https://www.cdc.gov/drowning/prevention/index.html" target="_blank" rel="noreferrer noopener">CDC · риски задержек дыхания в воде</a></div><p className="breathing-disclaimer">При заболеваниях сердца или лёгких, беременности или регулярных симптомах обсуди подходящий режим со специалистом. При сильной боли в груди или выраженной одышке нужна срочная медицинская помощь.</p></section>
  </section>
}
