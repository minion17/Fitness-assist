// Theme choice: 'auto' follows Telegram (light -> light, otherwise dark), or a fixed theme.
// Saved on the account (the Mini App's address changes with the tunnel, so browser storage alone gets lost);
// localStorage is only a fast first paint before the account loads.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { tg } from './telegram'

export type ThemePref = 'auto' | 'dark' | 'light' | 'green'
export type Theme = Exclude<ThemePref, 'auto'>

export const THEMES: Record<ThemePref, string> = { auto: 'Как в Telegram', dark: 'Тёмная', light: 'Светлая', green: 'Салатовая' }
// Stored accent IDs stay stable; each light-theme accent has a readable ink, brighter display colour and pale selection tint.
export const ACCENTS = ['#c8f169', '#5ef2b0', '#a98bff', '#ff8a5b']

// Matte light palette: separate fills, small text and large numbers.
export const LIGHT: Record<string, { fill: string; text: string; display: string; tint: string }> = {
  '#c8f169': { fill: '#56951b', text: '#35731a', display: '#56951b', tint: '#e7f8d3' },
  '#5ef2b0': { fill: '#009474', text: '#007253', display: '#009474', tint: '#d8f8ec' },
  '#a98bff': { fill: '#9063e6', text: '#7746db', display: '#9063e6', tint: '#efe8ff' },
  '#ff8a5b': { fill: '#d86b18', text: '#ac4908', display: '#d86b18', tint: '#ffedda' },
}

const BG: Record<Theme, string> = { dark: '#0e0f12', light: '#f5f7fb', green: '#0e1510' }

function read(key: string, fallback: string): string {
  try { return localStorage.getItem(key) ?? fallback } catch { return fallback }
}
/** The chosen accent itself, not its darker light-theme version: for the always dark weekly poster. */
export const storedAccent = () => read('fa.accent', ACCENTS[0])
function write(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* private mode: keep in memory only */ }
}

export function resolveTheme(pref: ThemePref, telegramScheme = tg?.colorScheme): Theme {
  if (pref !== 'auto') return pref
  return telegramScheme === 'light' ? 'light' : 'dark'
}

export type ThemeSettings = { theme: ThemePref | null; accent: string | null }

export function useTheme(save?: (patch: Partial<ThemeSettings>) => void | Promise<unknown>) {
  const [pref, setPref] = useState<ThemePref>(() => read('fa.theme', 'auto') as ThemePref)
  const [accent, setAccent] = useState(() => read('fa.accent', ACCENTS[0]))
  const [scheme, setScheme] = useState(tg?.colorScheme)
  const theme = resolveTheme(pref, scheme)
  const saveRef = useRef(save)
  useEffect(() => { saveRef.current = save })
  // Keep the latest explicit choices while a previous account write is in flight.
  // The UI and local storage update immediately, independently of network latency.
  const pendingSave = useRef<Partial<ThemeSettings> | null>(null)
  const saving = useRef(false)
  function persist(patch: Partial<ThemeSettings>) {
    if (!saveRef.current) return
    pendingSave.current={...pendingSave.current,...patch}
    if(saving.current)return
    saving.current=true
    void (async()=>{
      try {
        while(pendingSave.current){
          const next=pendingSave.current;pendingSave.current=null
          try{await saveRef.current?.(next)}catch{/* local preference stays usable offline */}
        }
      } finally {saving.current=false}
    })()
  }

  useEffect(() => {
    const onChange = () => setScheme(tg?.colorScheme)
    tg?.onEvent?.('themeChanged', onChange)
    return () => tg?.offEvent?.('themeChanged', onChange)
  }, [])

  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    const light = theme === 'light' ? LIGHT[accent] ?? LIGHT[ACCENTS[0]] : null
    for (const [k, v] of Object.entries({
      '--accent': theme === 'green' ? null : light?.text ?? accent,
      '--accent-fill': light?.fill ?? null,
      '--accent-text': light?.text ?? null,
      '--primary-bg': light?.text ?? null,
      '--accent-tint': light?.tint ?? null,
      '--accent-display': light?.display ?? null,
    })) { if (v) root.style.setProperty(k, v); else root.style.removeProperty(k) }
    tg?.setHeaderColor?.(BG[theme])
    tg?.setBackgroundColor?.(BG[theme])
    tg?.setBottomBarColor?.(BG[theme])
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BG[theme])
  }, [theme, accent])

  return {
    pref, theme, accent,
    setPref: (p: ThemePref) => { setPref(p); write('fa.theme', p); persist({ theme: p }) },
    setAccent: (a: string) => { setAccent(a); write('fa.accent', a); persist({ accent: a }) },
    /** Values from the account win; a choice made on this device before accounts kept it is uploaded once. */
    load: (s: ThemeSettings) => {
      if (s.theme) { setPref(s.theme); write('fa.theme', s.theme) }
      if (s.accent) { setAccent(s.accent); write('fa.accent', s.accent) }
      const local = { theme: s.theme ? undefined : read('fa.theme', 'auto'), accent: s.accent ? undefined : read('fa.accent', ACCENTS[0]) }
      const upload = { ...(local.theme && local.theme !== 'auto' ? { theme: local.theme as ThemePref } : {}),
        ...(local.accent && local.accent !== ACCENTS[0] ? { accent: local.accent } : {}) }
      if (Object.keys(upload).length) persist(upload)
    },
  }
}
