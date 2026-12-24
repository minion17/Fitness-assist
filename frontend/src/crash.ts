// Privacy-preserving crash reports from the Mini App (via signed /api/client-error).
import { ApiError, api, postJson, tg } from './telegram'
const sent = new Set<string>()
const kinds = ['TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'URIError', 'EvalError', 'Error'] as const
type Kind = typeof kinds[number] | 'ResourceError' | 'UnknownError'
export type CrashContext = 'render' | 'promise' | 'resource' | 'window'
export function crashKind(error: unknown, where: CrashContext): Kind {
  if (where === 'resource') return 'ResourceError'
  if (!(error instanceof Error)) return 'UnknownError'
  return kinds.includes(error.name as typeof kinds[number]) ? error.name as typeof kinds[number] : 'UnknownError'
}
/** Fixed categories only: no message, stack, user id, hash or URL parameters. */
export function reportCrash(error: unknown, where: CrashContext = 'window') {
  if (!tg?.initData) return
  const kind = crashKind(error, where), key = `${kind}:${where}`
  if (sent.has(key)) return
  sent.add(key)
  const file = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src')
  const build = file && /^\/assets\/index-[A-Za-z0-9_-]{8}\.js$/.test(file) ? file.slice(1) : ''
  api('/api/client-error', postJson({ message: kind, where, stack: '', build })).catch(() => {})
}
export function watchCrashes() {
  window.addEventListener('error', e => reportCrash(e instanceof ErrorEvent ? e.error : undefined,e instanceof ErrorEvent ? 'window' : 'resource'),true)
  window.addEventListener('unhandledrejection', e => { if (!(e.reason instanceof ApiError)) reportCrash(e.reason,'promise') })
}
