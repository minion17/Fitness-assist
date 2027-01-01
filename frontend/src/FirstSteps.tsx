// Home, for newcomers: four first actions, each one tap away. Gone when all are done; "Свернуть" keeps a one-line bar to reopen it.
import { useState } from 'react'
import { Chevron } from './ui'
import {Icon} from './icons'

export type Step = { key: string; title: string; hint: string; done: boolean; action: () => void }
const HIDDEN = 'fa.firstStepsHidden' // "1" = collapsed to the one-line bar

export default function FirstSteps({ steps }: { steps: Step[] }) {
  // not chosen yet: after the first step it folds into the bar by itself, so the big card stops taking half the screen
  const [chosen, setChosen] = useState<boolean | null>(() => { try { const v = localStorage.getItem(HIDDEN); return v === null ? null : v === '1' } catch { return null } })
  const done = steps.filter((s) => s.done).length
  const collapsed = chosen ?? done >= 1
  if (done === steps.length) return null
  const next = steps.find((s) => !s.done)

  function collapse(value: boolean) {
    setChosen(value)
    try { localStorage.setItem(HIDDEN, value ? '1' : '0') } catch { /* private mode: remembered for this session only */ }
  }

  if (collapsed) {
    return (
      <button className="card first-steps-bar" onClick={() => collapse(false)} aria-label={`Первые шаги: ${done} из ${steps.length}. Открыть`}>
        <span className="first-steps-ring" style={{ '--p': `${(done / steps.length) * 100}%` } as React.CSSProperties} aria-hidden="true" />
        <span className="step-text"><b>Первые шаги · {done} из {steps.length}</b>{next && <span className="sub">Дальше: {next.title.toLowerCase()}</span>}</span>
        <span className="step-go" aria-hidden="true"><Chevron dir="right" /></span>
      </button>
    )
  }

  return (
    <section className="card first-steps" aria-label="Первые шаги">
      <div className="card-head">
        <h2>Первые шаги</h2>
        <span className="sub">{done} из {steps.length}</span>
      </div>
      <div className="bar"><i style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      <FirstStepList steps={steps} />
      <button className="link first-steps-hide" onClick={() => collapse(true)}>Свернуть</button>
    </section>
  )
}

function FirstStepList({steps}:{steps:Step[]}){
 const next=steps.find(s=>!s.done)
 return (
      <ol className="first-steps-list">
        {steps.map((s) => (
          <li key={s.key} className={s.done ? 'done' : s === next ? 'next' : ''}>
            <button disabled={s.done} onClick={s.action} aria-label={s.done ? `${s.title} — сделано` : s.title}>
              <span className="step-mark" aria-hidden="true">{s.done ? '✓' : ''}</span>
              <span className="step-text"><b>{s.title}</b>{!s.done && <span className="sub">{s.hint}</span>}</span>
              {!s.done && <span className="step-go" aria-hidden="true"><Chevron dir="right" /></span>}
            </button>
          </li>
        ))}
      </ol>
 )
}
/** The existing first actions live under one compact control in the day's progress, never above the dashboard. */
export function FirstStepsHeading({steps=[]}:{steps?:Step[]}){
 const [open,setOpen]=useState(false)
 const done=steps.filter(s=>s.done).length
 const visible=steps.length>done
 return <>
  <div className="day-menu-head day-menu-head-with-steps"><h2>Прогресс <em>дня</em></h2>
   {visible&&<button className="first-steps-trigger" type="button" aria-expanded={open} aria-controls="home-first-steps" aria-label={`Первые шаги: ${done} из ${steps.length}`} title="Первые шаги" onClick={()=>setOpen(v=>!v)}><span className="first-steps-medallion" aria-hidden="true"><Icon name="flag" size={19}/></span><span className="first-steps-label">Первые шаги<span className="first-steps-segments" aria-hidden="true">{steps.map(step=><i key={step.key} className={step.done?'is-done':''}/>)}</span></span><Chevron dir={open?'down':'right'}/></button>}
  </div>
  {visible&&open&&<div className="first-steps-inline" id="home-first-steps">
    <div className="first-steps-inline-head"><h3>Первые шаги</h3><small>{done} из {steps.length}</small></div>
    <div className="bar"><i style={{width:(done/steps.length)*100+'%'}}/></div>
    <FirstStepList steps={steps}/>
  </div>}
 </>
}
