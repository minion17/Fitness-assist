import { flushSync } from 'react-dom'
import './themeTransition.css'

type NativeTransition = { finished: Promise<void>; ready: Promise<void>; skipTransition(): void }
type TransitionDocument = Document & { startViewTransition?: (update: () => void) => NativeTransition }
let generation = 0
let native: NativeTransition | undefined
let overlay: HTMLElement | undefined
let timer: ReturnType<typeof setTimeout> | undefined
const root = () => document.documentElement
function cleanNative() {
  root().classList.remove('theme-dissolve-active')
}
function clearOverlay() {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  overlay?.remove(); overlay = undefined
}
function particles() {
  const layer = document.createElement('div')
  layer.className = 'theme-droplets'; layer.setAttribute('aria-hidden','true')
  for (let i=0;i<48;i++) {
    const dot=document.createElement('span')
    const lanes=((i*19)%47)/46
    dot.style.setProperty('--y',`${2+lanes*96}%`)
    dot.style.setProperty('--dx',`${-window.innerWidth-48-(i%7)*7}px`)
    dot.style.setProperty('--dy',`${((i*13)%31)-15}px`)
    dot.style.setProperty('--size',`${2+((i*7)%5)}px`)
    dot.style.setProperty('--delay',`${(i%8)*15}ms`)
    layer.append(dot)
  }
  document.body.append(layer); overlay=layer
  timer=setTimeout(clearOverlay,950)
}

/** Only explicit theme-picker actions animate. Theme sync, startup and reduced motion stay instant. */
export function switchThemeWithMotion(_target: HTMLElement, commit: () => void, animate = true) {
  const id=++generation
  native?.skipTransition(); native=undefined; cleanNative(); clearOverlay()
  if (!animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { commit(); return }
  const doc=document as TransitionDocument
  if (typeof doc.startViewTransition==='function' && typeof globalThis.CSS?.registerProperty==='function' && globalThis.CSS?.supports?.('mask-image','radial-gradient(black,transparent)')) {
    root().classList.add('theme-dissolve-active')
    try {
      const transition=doc.startViewTransition(()=>{if(id===generation) flushSync(commit)})
      native=transition
      // Interrupted native transitions reject ready; the current request remains authoritative.
      void transition.ready.catch(()=>{})
      const finish=()=>{if(id===generation){native=undefined;cleanNative()}}
      void transition.finished.then(finish,finish)
      return
    } catch { cleanNative() }
  }
  commit(); particles()
}
