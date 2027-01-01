import {expect,test,vi} from 'vitest'
import {shouldWarmTabs,scheduleMobileWarm} from './mobilePerf'
test('optional warm-up skipped offline, background, data saver and weak links',()=>{const good={online:true,visible:true};expect(shouldWarmTabs(good)).toBe(true);for(const a of [{online:false},{visible:false},{connection:{saveData:true}},{connection:{effectiveType:'3g'}},{connection:{downlink:1}}])expect(shouldWarmTabs({...good,...a})).toBe(false);expect(shouldWarmTabs({...good,connection:{effectiveType:'4g',downlink:8}})).toBe(true)})

test('optional warm-up waits for the quiet window, checks current link again, and is cancellable',()=>{
 vi.useFakeTimers()
 const network=Object.getOwnPropertyDescriptor(navigator,'connection'),idle=Object.getOwnPropertyDescriptor(window,'requestIdleCallback')
 const connection={effectiveType:'4g',downlink:8,saveData:false}
 Object.defineProperty(navigator,'connection',{configurable:true,value:connection})
 Object.defineProperty(window,'requestIdleCallback',{configurable:true,value:undefined})
 try{
  const work=vi.fn(), cancel=scheduleMobileWarm(work)
  vi.advanceTimersByTime(1499);expect(work).not.toHaveBeenCalled()
  cancel();vi.advanceTimersByTime(10);expect(work).not.toHaveBeenCalled()
  scheduleMobileWarm(work);connection.effectiveType='3g';vi.advanceTimersByTime(1500);expect(work).not.toHaveBeenCalled()
  connection.effectiveType='4g';scheduleMobileWarm(work);vi.advanceTimersByTime(1500);expect(work).toHaveBeenCalledTimes(1)
 }finally{vi.useRealTimers();if(network)Object.defineProperty(navigator,'connection',network);else Reflect.deleteProperty(navigator,'connection');if(idle)Object.defineProperty(window,'requestIdleCallback',idle);else Reflect.deleteProperty(window,'requestIdleCallback')}
})
