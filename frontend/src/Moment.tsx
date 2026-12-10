// Small celebrations with Nex: the day's ring closes, the streak reaches a milestone. Confetti, a short buzz, one line.
// Never on open: only when the change happens while the screen is in front of the person.
import { useEffect, useRef, useState } from 'react'
import Confetti from './Confetti'
import { haptic } from './haptics'
import { NexSpot } from './NexNote'

export const MILESTONES = [7, 14, 30, 60, 100, 200, 365]
export type MomentData = { key: string; title: string; text: string }
const KEY = 'fa.moments'

const seen = (): Record<string, number | string> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
const remember = (patch: Record<string, number | string>) => { try { localStorage.setItem(KEY, JSON.stringify({ ...seen(), ...patch })) } catch { /* private mode: the worst case is a repeat */ } }

/** What to celebrate now. `progress` and `streak` are the day's numbers; `today` is the local ISO date. */
export function useMoment(progress: number, streak: number, loading: boolean, today: string): [MomentData | null, () => void] {
  const [moment, setMoment] = useState<MomentData | null>(null)
  const before = useRef<{ progress: number; streak: number } | null>(null)
  useEffect(() => {
    if (loading) return
    const prev = before.current
    before.current = { progress, streak }
    if (!prev) { // the first look: only learn where things stand, so an old milestone never pops up on open
      const s = seen()
      if (typeof s.streak !== 'number') remember({ streak: Math.max(0, ...MILESTONES.filter(m => m <= streak)) })
      return
    }
    const s = seen()
    const reached = Math.max(0, ...MILESTONES.filter(m => m <= streak))
    if (streak > prev.streak && reached > ((s.streak as number) ?? 0)) {
      remember({ streak: reached })
      setMoment({ key: `streak${reached}`, title: `${reached} дней подряд!`, text: 'Некс гордится. Серия растёт, привычка уже работает на тебя.' })
    } else if (prev.progress < 100 && progress >= 100 && s.closed !== today) {
      remember({ closed: today })
      setMoment({ key: `closed${today}`, title: 'День закрыт на 100%', text: 'Еда, вода и всё остальное в норме. Отличная работа!' })
    }
  }, [progress, streak, loading, today])
  useEffect(() => {
    if (!moment) return
    haptic('success')
    const id = setTimeout(() => setMoment(null), 4200)
    return () => clearTimeout(id)
  }, [moment])
  return [moment, () => setMoment(null)]
}

export function Moment({ moment, onClose }: { moment: MomentData; onClose: () => void }) {
  return <>
    <div className="moment-confetti"><Confetti key={moment.key} /></div>
    <button className="moment" onClick={onClose} role="status" aria-label={`${moment.title}. ${moment.text}`}>
      <NexSpot emotion="celebrate" size={72} />
      <span><b>{moment.title}</b><small>{moment.text}</small></span>
    </button>
  </>
}
