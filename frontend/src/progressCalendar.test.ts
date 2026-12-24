import {describe, expect, it} from 'vitest'
import {calendarWindow, summarizeNutrition, sliceStats} from './progressCalendar'
import type {Day, Stats} from './stats'
const now = new Date(2026,11,24,12)
const row = (date:string,kcal:number,food_logged:boolean = true,goal=2000):Day => ({date,kcal,food_logged,goal,protein:100,fat:50,carbs:150,water_ml:1000,workouts:0})
describe('calendar periods',()=>{
 it('week always spans Monday to Sunday, future days are disabled',()=>{
  const x = calendarWindow(7,now)
  expect([x.start,x.end,x.requestDays]).toEqual(['2026-12-21','2026-12-27',7])
  expect(x.buckets.map(x=>x.label)).toEqual(['Пн','Вт','Ср','Чт','Пт','Сб','Вс'])
  expect(x.buckets.filter(x=>x.future).map(x=>x.start)).toEqual(['2026-12-25','2026-12-26','2026-12-27'])
 })
 it('month clips Monday-based weeks to the calendar month, including fifth week',()=>{
  const x=calendarWindow(30,now)
  expect(x.buckets.map(b=>[b.start,b.end])).toEqual([['2026-12-01','2026-12-06'],['2026-12-07','2026-12-13'],['2026-12-14','2026-12-20'],['2026-12-21','2026-12-27'],['2026-12-28','2026-12-31']])
  expect(x.requestDays).toBe(24)
 })
 it('3 and 12 months count actual calendar months including the current one',()=>{
  const x=calendarWindow(90,new Date(2027,0,4,12));expect(x.buckets.map(b=>b.start)).toEqual(['2026-11-01','2026-12-01','2027-01-01'])
  const y=calendarWindow(365,new Date(2024,11,31,12));expect(y.buckets.length).toBe(12);expect(y.requestDays).toBe(366)
 })
 it('includes a sixth partial week and handles new year',()=>{
  let x=calendarWindow(30,new Date(2026,7,31,12));expect(x.buckets.length).toBe(6);expect(x.buckets[5].start).toBe('2026-08-31')
  x=calendarWindow(7,new Date(2027,0,1,12));expect(x.start).toBe('2026-12-28');expect(x.end).toBe('2027-01-03')
 })
 it('counts explicit zero but never counts missing dates or gives them a zero average',()=>{
  const s=summarizeNutrition([row('2026-12-01',1000,true,1000),row('2026-12-02',0,false),row('2026-12-03',0,true,2000)],2000)
  expect(s.logged).toBe(2);expect(s.averageKcal).toBe(500);expect(s.percent).toBe(33);expect(s.inNorm).toBe(1)
  expect(summarizeNutrition([row('2026-12-02',0,false)],2000).averageKcal).toBeNull()
 })
 it('selection slices day/weight/exercise data and never includes future dates',()=>{
  const x:Stats={days:[row('2026-12-01',1000),row('2026-12-08',2000),row('2026-12-25',1000)],goal:null,weight:[{date:'2026-12-01',kg:80},{date:'2026-12-08',kg:81}],exercises:[{id:1,name:'Жим',points:[{date:'2026-12-08',kg:50,reps:10}]}]}
  const s=sliceStats(x,'2026-12-01','2026-12-06');expect(s.days.length).toBe(1);expect(s.weight.length).toBe(1);expect(s.exercises).toEqual([])
 })
})
