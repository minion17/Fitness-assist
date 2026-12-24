import { useEffect, useState } from 'react'
import { ACTIVE_EVENT, loadActive } from './activeWorkout'
import './UpdateNotice.css'
const INTERVAL = 5 * 60_000
const entry = (path: unknown): string | null => typeof path === 'string' && /^\/?assets\/[\w.-]+\.js$/.test(path) ? path.replace(/^\//, '') : null
let dismissed = ''
export const currentBuild = () => entry(document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src'))
export function advertisedBuild(manifest: unknown): string | null {
  const entries = manifest as Record<string, { file?: string; isEntry?: boolean }> | null
  const main = entries?.['index.html'] ?? entries?.['src/main.tsx']
  return main?.isEntry ? entry(main.file) : null
}
// On ordinary Home only. Explicit reload; never interrupt a live workout.
export default function UpdateNotice({ build = currentBuild(), enabled = import.meta.env.PROD, reload = () => location.reload() }: {
  build?: string | null; enabled?: boolean; reload?: () => void
}) {
  const [available, setAvailable] = useState('')
  const [blocked, setBlocked] = useState(() => !!loadActive() || navigator.onLine === false)
  useEffect(() => {
    if (!enabled || !build) return
    let stopped = false, pending = false
    let request: AbortController | null = null
    const state = () => setBlocked(!!loadActive() || navigator.onLine === false)
    const check = async () => {
      state()
      if (document.visibilityState === 'hidden' || navigator.onLine === false || pending || stopped) return
      pending = true
      const controller = new AbortController(); request = controller
      const timeout = window.setTimeout(() => controller.abort(), 5000)
      try {
        const r = await fetch('/.vite/manifest.json', { cache: 'no-store', credentials: 'omit', signal: controller.signal })
        if (!r.ok) return
        const next = advertisedBuild(await r.json())
        if (!stopped && next) setAvailable(next !== build && next !== dismissed ? next : '')
      } catch { /* offline: no new update verified */ }
      finally { window.clearTimeout(timeout); request = null; pending = false }
    }
    const checkSoon = () => { void check() }
    const visibility = () => { if (document.visibilityState !== 'hidden') checkSoon(); else request?.abort() }
    const interval = window.setInterval(checkSoon, INTERVAL)
    window.addEventListener('online', checkSoon);window.addEventListener('offline', state);window.addEventListener('storage', state)
    window.addEventListener(ACTIVE_EVENT, state);document.addEventListener('visibilitychange', visibility);checkSoon()
    return () => {stopped = true;request?.abort();window.clearInterval(interval);window.removeEventListener('online', checkSoon);window.removeEventListener('offline', state);window.removeEventListener('storage', state);window.removeEventListener(ACTIVE_EVENT, state);document.removeEventListener('visibilitychange', visibility)}
  }, [enabled, build])
  if (!enabled || !available || blocked || loadActive()) return null
  return <aside className="app-update-notice" aria-label="Обновление приложения"><span role="status">Доступна новая версия NEXTLY</span><div><button className="link" onClick={() => { dismissed = available; setAvailable('') }}>Позже</button><button className="link" onClick={() => { if (!loadActive() && navigator.onLine !== false) reload(); else setBlocked(true) }}>Обновить</button></div></aside>
}
