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
  for (const key of ['--theme-x','--theme-y','--theme-mask-end','--theme-mask-left','--theme-mask-top']) root().style.removeProperty(key)
}
function clearOverlay() {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  overlay?.remove(); overlay = undefined
}
function particles(x: number, y: number, radius: number) {
  const layer = document.createElement('div')
  layer.className = 'theme-droplets'; layer.setAttribute('aria-hidden','true')
  layer.style.setProperty('--origin-x', `${x}px`); layer.style.setProperty('--origin-y', `${y}px`)
  layer.style.setProperty('--wave-size', `${Math.min(radius * 1.5, 720)}px`)
  for (let i=0;i<32;i++) {
    const dot=document.createElement('span')
    const angle=i*2.39996323, distance=Math.min(radius, 430)*(.23+.63*((i*17)%31)/30)
    dot.style.setProperty('--dx',`${Math.cos(angle)*distance}px`)
    dot.style.setProperty('--dy',`${Math.sin(angle)*distance}px`)
    dot.style.setProperty('--size',`${4+((i*7)%11)}px`)
    dot.style.setProperty('--delay',`${(i%5)*16}ms`)
    layer.append(dot)
  }
  document.body.append(layer); overlay=layer
  timer=setTimeout(clearOverlay,850)
}

/** Only explicit theme-picker actions animate. Theme sync, startup and reduced motion stay instant. */
export function switchThemeWithMotion(target: HTMLElement, commit: () => void, animate = true) {
  const id=++generation
  native?.skipTransition(); native=undefined; cleanNative(); clearOverlay()
  if (!animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { commit(); return }
  const bounds=target.getBoundingClientRect()
  const x=Math.max(0,Math.min(window.innerWidth,bounds.left+bounds.width/2))
  const y=Math.max(0,Math.min(window.innerHeight,bounds.top+bounds.height/2))
  const radius=Math.hypot(Math.max(x,window.innerWidth-x),Math.max(y,window.innerHeight-y))
  const doc=document as TransitionDocument
  if (typeof doc.startViewTransition==='function' && globalThis.CSS?.supports?.('mask-image','radial-gradient(black,transparent)')) {
    const size=Math.ceil(radius*6+64)
    for (const [k,v] of Object.entries({'--theme-x':x,'--theme-y':y,'--theme-mask-end':size,'--theme-mask-left':x-size/2,'--theme-mask-top':y-size/2})) root().style.setProperty(k,`${v}px`)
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
  commit(); particles(x,y,radius)
}
