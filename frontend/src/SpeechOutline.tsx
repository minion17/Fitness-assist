import { useLayoutEffect, useRef, useState } from 'react'

/** Draw at actual pixel dimensions so corners and the speech tail never stretch. */
export default function SpeechOutline() {
  const ref = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ width: 240, height: 100 })
  useLayoutEffect(() => {
    const svg = ref.current
    if (!svg) return
    const measure = () => {
      const { width, height } = svg.getBoundingClientRect()
      if (width > 0 && height > 0) setSize(old => old.width === width && old.height === height ? old : { width, height })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])
  const { width: w, height: h } = size
  const x = 9, r = Math.min(18, h / 4), y = h * .55
  const d = `M${x+r} .75 H${w-r-.75} Q${w-.75} .75 ${w-.75} ${r+.75} V${h-r-.75} Q${w-.75} ${h-.75} ${w-r-.75} ${h-.75} H${x+r} Q${x} ${h-.75} ${x} ${h-r-.75} V${y+8} Q5 ${y+5} 1 ${y+1} Q0 ${y} 1 ${y-1} Q5 ${y-5} ${x} ${y-8} V${r+.75} Q${x} .75 ${x+r} .75 Z`
  return <svg ref={ref} className="nex-speech-outline" aria-hidden="true" focusable="false" viewBox={`0 0 ${w} ${h}`}><path d={d} /></svg>
}
