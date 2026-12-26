import { flushSync } from 'react-dom'
import './themeTransition.css'
import windRtl from './theme-wind-rtl.png'
import windLtr from './theme-wind-ltr.png'

type WindDirection = 'rtl' | 'ltr'
let windPrefetched = false
export function prefetchThemeWind() {
  if (windPrefetched || typeof document.startViewTransition!=='function' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  windPrefetched=true
  // Warm the asset cache, without retaining decoded image objects for the lifetime of the app.
  for(const src of [windRtl,windLtr]){const image=new Image();image.src=src;void image.decode?.().catch(()=>{})}
}

type NativeTransition = { finished: Promise<void>; ready: Promise<void>; skipTransition(): void }
type TransitionDocument = Document & { startViewTransition?: (update: () => void) => NativeTransition }
let generation = 0
let native: NativeTransition | undefined
let overlay: HTMLElement | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let watchdog: ReturnType<typeof setTimeout> | undefined
const root = () => document.documentElement
function cleanNative() {
  if(watchdog!==undefined)clearTimeout(watchdog);watchdog=undefined
  root().classList.remove('theme-dissolve-active','theme-dissolve-ltr')
}
function clearOverlay() {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  overlay?.remove(); overlay = undefined
}
function particles(direction: WindDirection) {
  const layer = document.createElement('div')
  layer.className = 'theme-droplets'; layer.setAttribute('aria-hidden','true')
  for (let i=0;i<48;i++) {
    const dot=document.createElement('span')
    const lanes=((i*19)%47)/46
    dot.style.setProperty('--y',`${2+lanes*96}%`)
    dot.style.setProperty('--start-x',direction==='ltr'?'0%':'100%')
    dot.style.setProperty('--dx',`${(window.innerWidth+48+(i%7)*7)*(direction==='ltr'?1:-1)}px`)
    dot.style.setProperty('--dy',`${((i*13)%31)-15}px`)
    dot.style.setProperty('--size',`${2+((i*7)%5)}px`)
    dot.style.setProperty('--delay',`${(i%8)*15}ms`)
    layer.append(dot)
  }
  document.body.append(layer); overlay=layer
  timer=setTimeout(clearOverlay,950)
}

/** Only explicit theme-picker actions animate. Theme sync, startup and reduced motion stay instant. */
export function switchThemeWithMotion(_target: HTMLElement, commit: () => void, animate = true, direction: WindDirection = 'rtl') {
  const id=++generation
  native?.skipTransition(); native=undefined; cleanNative(); clearOverlay()
  if (!animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { commit(); return }
  const doc=document as TransitionDocument
  if (typeof doc.startViewTransition==='function' && globalThis.CSS?.supports?.('mask-image','radial-gradient(black,transparent)')) {
    root().classList.add('theme-dissolve-active')
    if(direction==='ltr')root().classList.add('theme-dissolve-ltr')
    let applied=false
    const apply=()=>{if(id===generation&&!applied){applied=true;flushSync(commit)}}
    try {
      const transition=doc.startViewTransition(apply)
      native=transition
      // Interrupted native transitions reject ready; the current request remains authoritative.
      void transition.ready.catch(()=>{})
      const finish=()=>{if(id===generation){apply();native=undefined;cleanNative()}}
      const abort=()=>{if(id===generation){transition.skipTransition();finish()}}
      // A stalled snapshot is not worth delaying the user's choice. The second
      // guard releases a stuck native animation even after its update applied.
      watchdog=setTimeout(()=>{if(!applied)abort();else watchdog=setTimeout(abort,950)},240)
      void transition.finished.then(finish,finish)
      return
    } catch { cleanNative() }
  }
  commit(); particles(direction)
}
