import {expect,test} from 'vitest'
import {shouldWarmTabs} from './mobilePerf'
test('optional warm-up skipped offline, background, data saver and weak links',()=>{const good={online:true,visible:true};expect(shouldWarmTabs(good)).toBe(true);for(const a of [{online:false},{visible:false},{connection:{saveData:true}},{connection:{effectiveType:'3g'}},{connection:{downlink:1}}])expect(shouldWarmTabs({...good,...a})).toBe(false);expect(shouldWarmTabs({...good,connection:{effectiveType:'4g',downlink:8}})).toBe(true)})
