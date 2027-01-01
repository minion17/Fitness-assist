/** Optional background compilation only. Navigation must always load its own screen. */
export function shouldWarmTabs({ online, visible, connection }: { online: boolean; visible: boolean; connection?: { saveData?: boolean; effectiveType?: string; downlink?: number } }) {
  return online && visible && !connection?.saveData && !['slow-2g','2g','3g'].includes(connection?.effectiveType ?? '') && !(typeof connection?.downlink === 'number' && connection.downlink < 2)
}
export const mobileWarmAllowed = () => shouldWarmTabs({online:navigator.onLine !== false, visible:document.visibilityState !== 'hidden', connection:(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string;downlink?:number}}).connection})

/** Give the rendered screen/network a quiet window before starting optional compilation or data fetches. */
export function scheduleMobileWarm(work: () => void): () => void {
  if (!mobileWarmAllowed()) return () => {}
  const w = window as unknown as {requestIdleCallback?: (cb: () => void) => number; cancelIdleCallback?: (id: number) => void}
  let idle: number | undefined
  const run = () => { if (mobileWarmAllowed()) work() }
  const timer = window.setTimeout(() => {
    if (!mobileWarmAllowed()) return
    if (w.requestIdleCallback) idle = w.requestIdleCallback(run); else run()
  }, 1500)
  return () => { clearTimeout(timer); if (idle !== undefined) w.cancelIdleCallback?.(idle) }
}
