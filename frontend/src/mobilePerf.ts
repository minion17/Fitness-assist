/** Optional background compilation only. Navigation must always load its own screen. */
export function shouldWarmTabs({ online, visible, connection }: { online: boolean; visible: boolean; connection?: { saveData?: boolean; effectiveType?: string; downlink?: number } }) {
  return online && visible && !connection?.saveData && !['slow-2g','2g','3g'].includes(connection?.effectiveType ?? '') && !(typeof connection?.downlink === 'number' && connection.downlink < 2)
}
export const mobileWarmAllowed = () => shouldWarmTabs({online:navigator.onLine !== false, visible:document.visibilityState !== 'hidden', connection:(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string;downlink?:number}}).connection})
