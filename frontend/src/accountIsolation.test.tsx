import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { accountOwner, readPrivate, writePrivate, clearAccountStorage } from './accountCache'
import { loadActive, saveActive, type ActiveWorkout } from './activeWorkout'
import { cache, cached, saveSnapshot, loadSnapshot } from './snapshot'
import Questionnaire from './Questionnaire'
import { enqueue, pending, real } from './offline'

const identity=vi.hoisted(()=>({id:101 as number|null}))
vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),get tgUser(){return identity.id===null?undefined:{id:identity.id}}}))
const workout=(logId:number,title:string):ActiveWorkout=>({programId:1,dayId:11,title,logId,startedAt:Date.now()-40000,cur:1,sets:[[{reps:'12',weight:'45',saved:true,id:22}]],records:['Рекорд'],rest:null,workClock:{exercise:1,set:0,start:Date.now()-4000},restClock:{end:Date.now()+20000,result:'Подход',ei:0,si:0}})
beforeEach(()=>{localStorage.clear();sessionStorage.clear();identity.id=101})
afterEach(cleanup)

test('workout/timers and offline IDs only resume for their owner; no legacy migration and no guest data',()=>{
 const a=workout(-155,'A'),b=workout(33,'B'),legacy=workout(777,'unknown')
 localStorage.setItem('setly-active-workout',JSON.stringify(legacy))
 expect(loadActive()).toBeNull();saveActive(a)
 localStorage.setItem('setly-offline-ids:101',JSON.stringify({'-155':[71,Date.now()]}))
 enqueue({path:'/api/workout-logs/-155/sets',kind:'workout'})
 expect(loadActive()).toEqual(a);expect(real(-155)).toBe(71)
 identity.id=102;expect(loadActive()).toBeNull();expect(real(-155)).toBe(-155);expect(pending()).toEqual([]);saveActive(b)
 identity.id=null;expect(loadActive()).toBeNull();saveActive(legacy);expect(loadActive()).toBeNull()
 identity.id=101;expect(loadActive()).toEqual(a);expect(pending()).toHaveLength(1);saveActive(null)
 identity.id=102;expect(loadActive()).toEqual(b)
})
test('dev accounts separated and stale workout discarded',()=>{
 identity.id=-1;const a=workout(-1,'A');saveActive(a);identity.id=-2;expect(loadActive()).toBeNull()
 identity.id=-1;expect(loadActive()).toEqual(a);saveActive({...a,startedAt:Date.now()-7*3600_000});expect(loadActive()).toBeNull()
 identity.id=0;expect(accountOwner()).toBeNull()
})
test('questionnaire draft is scoped to owner and unknown legacy health record not loaded',()=>{
 localStorage.setItem('setly-q-short-v2',JSON.stringify({editing:false,screen:'about',d:{birth_year:'1981',healthAnswer:'yes'}}))
 const a=render(<Questionnaire initial={null} onSave={async()=>{}}/>)
 expect((screen.getByLabelText('Год рождения') as HTMLInputElement).value).toBe('')
 fireEvent.change(screen.getByLabelText('Год рождения'),{target:{value:'1998'}});a.unmount()
 identity.id=102;const b=render(<Questionnaire initial={null} onSave={async()=>{}}/>)
 expect((screen.getByLabelText('Год рождения') as HTMLInputElement).value).toBe('');b.unmount()
 identity.id=101;render(<Questionnaire initial={null} onSave={async()=>{}}/>)
 expect((screen.getByLabelText('Год рождения') as HTMLInputElement).value).toBe('1998')
})
test('snapshots/charts/account deletion act only on their owner',()=>{
 saveSnapshot({account:'A'});cache('stats30',{weight:65});writePrivate('setly-avatar','data:A');saveActive(workout(1,'A'))
 identity.id=102;expect(loadSnapshot()).toBeNull();expect(cached('stats30')).toBeNull();expect(readPrivate('setly-avatar',null)).toBeNull()
 saveSnapshot({account:'B'});cache('stats30',{weight:80});writePrivate('setly-avatar','data:B');saveActive(workout(2,'B'))
 identity.id=101;expect(loadSnapshot()).toEqual({account:'A'});expect(clearAccountStorage(101)).toBe(true);expect(loadSnapshot()).toBeNull();expect(cached('stats30')).toBeNull();expect(loadActive()).toBeNull()
 identity.id=102;expect(loadSnapshot()).toEqual({account:'B'});expect(cached('stats30')).toEqual({weight:80});expect(loadActive()?.title).toBe('B')
})
