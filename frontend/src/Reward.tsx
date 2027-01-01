import AchievementBadge from './AchievementBadge'
// Full-screen level-up celebration (Duolingo-style), shown when the level grows during the session.
import { useEffect, useId, useState } from 'react'
import { haptic } from './haptics'
import './Reward.css'

const CONFETTI = Array.from({ length: 18 }, (_, i) => i)

export default function Reward({ level, levelXp, needed, streak, onClose }: {
  level: number; levelXp: number; needed: number; streak: number; onClose: () => void
}) {
  const glassId = useId()
  useEffect(() => { haptic('success') }, [])
  return (
    <div className="reward level-reward" role="dialog" aria-modal="true" aria-label={`Новый уровень ${level}`}>
      <div className="confetti" aria-hidden="true">
        {CONFETTI.map((i) => <i key={i} style={{ left: `${(i * 53) % 100}%`, animationDelay: `${(i % 6) * 0.15}s` }} />)}
      </div>
      <div className="reward-body">
        <div className="level-emblem" aria-hidden="true">
          <span className="level-halo" />
          <svg className="level-hex" viewBox="0 0 140 156">
            <defs><linearGradient id={glassId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="var(--accent)" stopOpacity=".19" />
              <stop offset=".5" stopColor="var(--accent)" stopOpacity=".04" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity=".11" />
            </linearGradient></defs>
            <polygon className="level-hex-edge" points="70,2 138,40 138,116 70,154 2,116 2,40" fill={`url(#${glassId})`} />
            <polygon className="level-hex-highlight" points="70,7 133,43 133,113 70,149 7,113 7,43" fill="none" />
            <text className="level-number" x="70" y="82" textAnchor="middle" dominantBaseline="middle">{level}</text>
          </svg>
        </div>
        <p className="sub">Новый уровень!</p>
        <h1 className="reward-title">Уровень {level}</h1>
        <div className="reward-progress">
          <div className="bar"><i style={{ width: `${Math.min(100, (levelXp / needed) * 100)}%`, background: 'var(--accent)' }} /></div>
          <span className="sub">{levelXp} / {needed} XP до уровня {level + 1}</span>
        </div>
        {streak > 0 && <p className="sub">Серия: {streak} дн. подряд</p>}
      </div>
      <button className="btn" onClick={onClose} autoFocus>Продолжить</button>
    </div>
  )
}

/** Same celebration for a newly unlocked achievement. */
export function AchievementUnlocked({ code, icon, title, more, onClose, actionLabel = 'Отлично', viewing = false, hint, extra, stage, progress, target, quote, holder_percent }: {
  code: string; icon: string; title: string; more: number; onClose: () => void; actionLabel?: string; viewing?: boolean; hint?: string; extra?: React.ReactNode; stage?: number; progress?: number; target?: number; quote?: string; holder_percent?: number | null
}) {
  const [replay, setReplay] = useState(0)
  useEffect(() => { if (!viewing) haptic('success') }, [viewing])
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('keydown', escape); previous?.focus() }
  }, [onClose])
  const badge = (<button className="achievement-replay" aria-label="Повторить анимацию награды" onClick={() => setReplay((n) => n + 1)}>
          <span className="achievement-reveal" key={`${code}-${replay}`}>{viewing&&<span className="achievement-burst" aria-hidden="true"/>}<AchievementBadge code={code} fallback={icon} large /></span>
        </button>)
  if (viewing) return (
    <div className="award-overlay" role="presentation" onClick={onClose}>
      <section className="award-modal" role="dialog" aria-modal="true" aria-label={`Достижение: ${title}`} onClick={e => e.stopPropagation()}>
        <button className="award-close" onClick={onClose} aria-label="Закрыть" autoFocus>×</button>
        <div className="award-display" data-tier={stage}>{badge}</div>
        <div className="award-heading"><span>ДОСТИЖЕНИЕ</span><h2>{title}</h2></div>
        <div className="award-detail"><span>УСЛОВИЕ И ПРОГРЕСС</span><p>{hint}</p>{stage !== undefined && target !== undefined && progress !== undefined && <div className="award-tier-progress"><i style={{ width: `${Math.min(100, progress / target * 100)}%` }} /></div>}</div>
        {holder_percent != null && <p className="award-rarity">Получили {holder_percent}% активных пользователей</p>}
        {quote && <p className="award-quote">«{quote}»</p>}
        {extra}
      </section>
    </div>
  )
  return (
    <div className="reward" role="dialog" aria-modal="true" aria-label={`Достижение: ${title}`}>
      <div className="confetti" key={replay} aria-hidden="true">
        {CONFETTI.map((i) => <i key={i} style={{ left: `${(i * 53) % 100}%`, animationDelay: `${(i % 6) * 0.15}s` }} />)}
      </div>
      <div className="reward-body">
        {badge}
        <p className="sub">{viewing ? 'Достижение' : 'Новое достижение!'}</p>
        <h1 className="reward-title">{title}</h1>
        {viewing ? <><p className="sub">{hint}</p><p className="sub">Нажми на значок, чтобы повторить анимацию</p></> : <p className="sub">+25 XP</p>}
        {more > 0 && <p className="sub">И ещё {more} — посмотри в «Прогрессе»</p>}
      </div>
      {extra}
      <button className={extra ? "award-dismiss" : "btn"} onClick={onClose} autoFocus>{actionLabel}</button>
    </div>
  )
}

/** Isolated visual preview: never awards XP or changes achievement state. */
export function AchievementPreview() {
  const [replay, setReplay] = useState(0)
  return <>
    <AchievementUnlocked key={replay} code="norm_7" icon="🎯" title="Точно в цель" more={0}
      actionLabel="Повторить анимацию" onClose={() => setReplay((n) => n + 1)} />
    <a className="achievement-preview-exit" href="/">Закрыть просмотр ×</a>
    <span className="achievement-preview-label">Предпросмотр награды · прогресс не меняется</span>
  </>
}

/** Reuses the real level dialog without granting XP. */
export function LevelPreview() {
  const [open, setOpen] = useState(true)
  return open ? <Reward level={2} levelXp={45} needed={150} streak={1} onClose={() => setOpen(false)} />
    : <button className="btn" onClick={() => setOpen(true)}>Повторить повышение уровня</button>
}
