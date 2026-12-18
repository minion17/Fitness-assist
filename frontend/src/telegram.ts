// Minimal typing for the part of window.Telegram.WebApp we use.
type TgUser = { id: number; first_name?: string; last_name?: string; username?: string; photo_url?: string; is_premium?: boolean }

type WebApp = {
  initData: string
  initDataUnsafe: { user?: TgUser }
  ready(): void
  expand(): void
  colorScheme?: 'light' | 'dark'
  onEvent?(event: 'themeChanged' | 'fullscreenChanged' | 'homeScreenAdded', cb: () => void): void
  offEvent?(event: 'themeChanged' | 'fullscreenChanged' | 'homeScreenAdded', cb: () => void): void
  setHeaderColor?(color: string): void
  setBackgroundColor?(color: string): void
  setBottomBarColor?(color: string): void
  openTelegramLink?(url: string): void
  isVersionAtLeast?(version: string): boolean
  close?(): void
  shareToStory?(mediaUrl: string, params?: { text?: string; widget_link?: { url: string; name?: string } }): void
  disableVerticalSwipes?: () => void
  enableClosingConfirmation?: () => void
  disableClosingConfirmation?: () => void
  requestFullscreen?: () => void
  exitFullscreen?: () => void
  isFullscreen?: boolean
  addToHomeScreen?: () => void
  checkHomeScreenStatus?: (cb: (status: 'unsupported' | 'unknown' | 'added' | 'missed') => void) => void
  BackButton?: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void }
  HapticFeedback?: {
    selectionChanged(): void
    impactOccurred?(style: 'light' | 'medium' | 'heavy'): void
    notificationOccurred?(type: 'success' | 'warning' | 'error'): void
  }
}

declare global {
  interface Window {
    Telegram?: { WebApp: WebApp }
  }
}

/** Developer mode: on localhost, `?dev=1` signs in as a test account without Telegram (the server must run with DEV_AUTH=1 and
 *  checks everything itself; this is only the page's half). Accounts are negative ids, never real Telegram users. */
function devWebApp(real: WebApp | undefined): WebApp | undefined {
  try {
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) return real
    const n = Number(new URLSearchParams(location.search).get('dev') ?? sessionStorage.getItem('fa.dev'))
    if (!Number.isInteger(n) || n < 1 || n > 1000) return real
    sessionStorage.setItem('fa.dev', String(n))
    const user = { id: -n, first_name: 'Dev', username: `dev${n}`, language_code: 'ru' }
    return new Proxy((real ?? {}) as WebApp, { get: (t, k) => k === 'initData' ? `dev=${-n}` : k === 'initDataUnsafe' ? { user } : (t as never)[k] })
  } catch { return real }
}
export const tg: WebApp | undefined = devWebApp(window.Telegram?.WebApp)
export const tgUser: TgUser | undefined = tg?.initDataUnsafe.user

export function initTelegram() {
  if (!tg) return
  tg.ready()
  tg.expand()
  // a quick vertical move inside the app must not pull Telegram's sheet down (the whole app jumped on tab changes)
  tg.disableVerticalSwipes?.()
}

/** Public reference data (products, programs) — works outside Telegram too. */
export async function publicGet<T>(path: string): Promise<T> {
  const res = await fetch(path)
  if (!res.ok) throw new Error(`${res.status}`)
  return res.json()
}

export const postJson = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
export const putJson = (body: unknown): RequestInit => ({ ...postJson(body), method: 'PUT' })

/** Calls backend with signed initData; returns null outside Telegram. */
/** The phone's IANA zone, e.g. "Asia/Yekaterinburg": the server counts days and reminders in it. */
export const deviceTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { return '' } }

export async function api<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  if (!tg?.initData) return null
  const res = await fetch(path, { ...init, headers: { ...init.headers, Authorization: `tma ${tg.initData}`, 'X-Timezone': deviceTz() } })
  if (!res.ok) throw new ApiError(res.status, await res.text())
  return res.status === 204 ? null : res.json() // an empty answer (account deletion) is a success, not a JSON error
}

/** A signed GET for a binary answer (an image): null outside Telegram or on 404. */
export async function apiBlob(path: string): Promise<Blob | null> {
  if (!tg?.initData) return null
  const res = await fetch(path, { headers: { Authorization: `tma ${tg.initData}` } })
  return res.ok ? res.blob() : null
}

/** Error with the backend's human-readable `detail` as the message. */
export class ApiError extends Error {
  status: number
  constructor(status: number, body: string) {
    // only our server's JSON `detail` is shown; anything else (a tunnel's or proxy's HTML page) is not for people
    const plain = body.trim() && !body.includes('<') && body.length <= 200
    let detail = plain ? body.trim() : status >= 500 || status === 404 ? 'Нет связи с сервером. Попробуй через минуту' : 'Не получилось. Попробуй ещё раз'
    try { const d = JSON.parse(body).detail; if (typeof d === 'string') detail = d } catch { /* not JSON */ }
    super(detail)
    this.status = status
  }
}
