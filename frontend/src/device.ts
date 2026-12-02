// Phone niceties of a Telegram Mini App: the screen stays on and closing asks first while a workout is open, full screen
// for the workout, and the app's icon on the home screen. Each is skipped where the platform hasn't got it.
import { tg } from './telegram'

let lock: WakeLockSentinel | null = null
let awake = false
const relock = () => { if (awake && document.visibilityState === 'visible' && !lock) keepAwake(true) }

/** Keeps the screen on (the lock drops when the app goes to the background, so it's taken again on return). */
export function keepAwake(on: boolean) {
  awake = on
  if (!on) { lock?.release().catch(() => {}); lock = null; document.removeEventListener('visibilitychange', relock); return }
  document.addEventListener('visibilitychange', relock)
  navigator.wakeLock?.request('screen').then(l => { lock = l; l.addEventListener('release', () => { lock = null }) }).catch(() => {})
}

/** Telegram asks «Закрыть?» before the app is swiped away: unsaved sets aren't lost by accident. */
export function confirmClosing(on: boolean) {
  if (on) tg?.enableClosingConfirmation?.(); else tg?.disableClosingConfirmation?.()
}

export const canFullscreen = () => Boolean(tg?.requestFullscreen && tg.isVersionAtLeast?.('8.0'))
export const isFullscreen = () => Boolean(tg?.isFullscreen)
export function setFullscreen(on: boolean) {
  if (!canFullscreen()) return
  if (on) tg!.requestFullscreen!(); else tg!.exitFullscreen?.()
}

/** «Добавить на экран телефона»: offered once the app is in use, only where Telegram can and it isn't there yet. */
export function homeScreenStatus(): Promise<'missed' | 'added' | 'unsupported' | 'unknown'> {
  return new Promise(resolve => {
    if (!tg?.checkHomeScreenStatus || !tg.isVersionAtLeast?.('8.0')) return resolve('unsupported')
    tg.checkHomeScreenStatus(status => resolve(status))
  })
}
export const addToHomeScreen = () => tg?.addToHomeScreen?.()
