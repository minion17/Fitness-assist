import {accountOwner,readPrivate,writePrivate} from './accountCache'
import {isLocalSleepDev} from './SleepDiary'

export const WINDOW_MS=5*60_000
const WINDOW_KEY='nextly-sleep-prompt-window-v1'
export type PromptWindow={day:string;endsAt:number}
// Only used if browser storage is unavailable, never reset on component remount.
const volatileWindows=new Map<number|null,PromptWindow>()
export function getPromptWindow(day:string,owner:number|null):PromptWindow|null {
  const saved=readPrivate<PromptWindow|null>(WINDOW_KEY,null,owner)??volatileWindows.get(owner)
  return saved?.day===day&&Number.isFinite(saved.endsAt)?saved:null
}
export function startPromptWindow(day:string,now:number,owner:number|null):PromptWindow {
  const saved=getPromptWindow(day,owner)
  if(saved)return saved
  const next={day,endsAt:now+WINDOW_MS}
  if(!writePrivate(WINDOW_KEY,next,owner))volatileWindows.set(owner,next)
  return next
}

// Keep a late preview available only on the explicitly named local test screen,
// not on the normal app after morning. Preview still expires in five minutes.
export function promptEligible(now:number):boolean {
 const hour=new Date(now).getHours()
 return hour>=5 && (hour<12 || (isLocalSleepDev()&&new URLSearchParams(location.search).get('preview')==='sleep-layout'))
}
export function markAppSleepPrompt(now=Date.now()):void {
 const owner=accountOwner()
 if(owner!==null&&document.visibilityState!=='hidden'&&promptEligible(now))startPromptWindow(new Date(now).toLocaleDateString('sv-SE'),now,owner)
}
