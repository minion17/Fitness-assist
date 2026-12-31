import {expect,it} from 'vitest'
import {slides,wrapMonth,posterMetrics,type Wrap} from './MonthWrap'

export const quiet:Wrap={month:'2026-11',title:'ноябрь',complete:true,days:30,start:'2026-11-01',end:'2026-11-30',logged_days:0,in_norm:0,protein_avg:0,
  water_l:0,water_days:0,workouts:0,minutes:0,tonnage:0,record:null,record_count:0,breakfast:null,weight:null,active_days:0,strike_days:0,habits:0,food_highlight:null}
it('a quiet month has a truthful end and no poster full of zeros',()=>{
  expect(slides(quiet).map(s=>s.kind)).toEqual(['intro','empty'])
  expect(posterMetrics(quiet)).toEqual([])
})
it('a busy month has five chapters plus a private aggregate poster',()=>{
  const w={...quiet,logged_days:24,workouts:12,minutes:600,tonnage:31000,record:{exercise:'Жим лёжа',kg:80,step:5},record_count:2,
    food_highlight:{names:['Овсянка','Суп'],times:14,tied:true},weight:{from:82.4,to:80.9},water_l:52.5,water_days:25,active_days:27,strike_days:14}
  const s=slides(w)
  expect(s.map(x=>x.kind)).toEqual(['intro','training','activity','food','water','poster'])
  expect(s.find(x=>x.kind==='training')?.details.join(' ')).toContain('Жим лёжа')
  expect(s.find(x=>x.kind==='food')?.details.join(' ')).toContain('одинаково часто')
  expect(s.find(x=>x.kind==='food')?.details.join(' ')).not.toContain('любим')
  const publicData=JSON.stringify(posterMetrics(w))
  for(const privateValue of ['Жим лёжа','Овсянка','80.9','82.4'])expect(publicData).not.toContain(privateValue)
})
it('partial months do not claim a finished outcome or unmeasured days',()=>{
  const w={...quiet,complete:false,days:5,end:'2026-11-05',active_days:1,workouts:1}
  expect(slides(w)[0].title).toBe('Итоги на сегодня')
  expect(posterMetrics(w).map(x=>x.label)).toEqual(['Тренировок','Активных дней'])
})
it('default month still opens last month in the first week and current month later',()=>{
  expect(wrapMonth(new Date(2026,11,3))).toBe('ноябрь')
  expect(wrapMonth(new Date(2026,11,15))).toBe('декабрь')
})

it('main chapters communicate one headline and short real highlight, leaving explanation in details',()=>{
 const w={...quiet,workouts:12,minutes:720,active_days:24,strike_days:24,logged_days:22,water_days:24,water_l:43.2,
  record_count:1,record:{exercise:'Жим лёжа',kg:77.5,step:7.5},food_highlight:{names:['Гречка'],times:14,tied:false}}
 const scenes=slides(w)
 expect(scenes.find(s=>s.kind==='training')?.narration).toContain('77,5 кг')
 expect(scenes.find(s=>s.kind==='training')?.narration).toContain('+7,5')
 expect(scenes.find(s=>s.kind==='food')?.narration).toContain('Гречка')
 expect(scenes.find(s=>s.kind==='food')?.narration).toContain('14')
 expect(scenes.every(s=>s.narration.length<=100)).toBe(true)
})
