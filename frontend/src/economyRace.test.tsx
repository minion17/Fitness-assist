import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App'
import Progress from './Progress'
import { api, publicGet } from './telegram'
import { saveSnapshot } from './snapshot'
import type { EconomyState } from './Economy'

const identity=vi.hoisted(()=>({id:-982,first_name:'Test',active:true}))
vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),api:vi.fn(),publicGet:vi.fn().mockResolvedValue([]),tgUser:identity,get tg(){return identity.active?{initData:'dev=-982',ready:()=>{},expand:()=>{}}:undefined}}))
afterEach(()=>{identity.active=true;cleanup();localStorage.clear();sessionStorage.clear();vi.resetAllMocks()})

test('a late wallet read cannot undo a confirmed purchase in the UI',async()=>{
 window.scrollTo=()=>{}
 const date=new Date().toLocaleDateString('sv-SE')
 const profile={sex:'male',birth_year:1998,height_cm:182,weight_kg:78.4,activity:'moderate',goal:'weight_loss',targets:{calories:2100,protein:150,fat:70,carbs:220}}
 const initial:EconomyState={enabled:true,xp:420,level:3,level_xp:170,level_xp_needed:200,available:20,pending:0,debt:0,today_xp:0,domains:[],items:[{code:'aurora_nick',kind:'nick',price:20,owned:false,title:'Северное сияние'}],active_nick:null,active_theme:null,price_version:'v1',qualified_14:0,timezone:'UTC',rest_can_plan:false,rest_planned_tomorrow:false,rest_pending_today:false,rest_completed_today:false}
 const updated={...initial,xp:430,level_xp:180,today_xp:10}
 const bought={...updated,available:0,items:[{...initial.items[0],owned:true}]}
 let activateCalls=0, bootstrapCalls=0
 let release:(p:EconomyState)=>void=()=>{}
 const pending=new Promise<EconomyState>(r=>{release=r})
 const boot={auth:{id:identity.id,economy_preview:true,progress:{xp:initial.xp,level:initial.level,level_xp:initial.level_xp,level_xp_needed:initial.level_xp_needed},profile,recommended_program:null,settings:{program_id:null}},food_day:{date,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},water:{ml:1750,goal_ml:2000},week:{streak:0,days:[]},workout_logs:[],measurements:[],achievements:{items:[],new:[],freezes:0},programs:[],quests:null,ai:null}
 saveSnapshot(boot)
 vi.mocked(publicGet).mockResolvedValue([])
 vi.mocked(api).mockImplementation(async path=>{
   if(path.startsWith('/api/bootstrap')){bootstrapCalls++;return (bootstrapCalls===1?boot:{...boot,water:{ml:2000,goal_ml:2000},auth:{...boot.auth,progress:{xp:updated.xp,level:updated.level,level_xp:updated.level_xp,level_xp_needed:updated.level_xp_needed}}}) as never}
   if(path==='/api/economy/activate'){activateCalls++;return (activateCalls===1?initial:pending) as never}
   if(path==='/api/water')return {ml:2000,goal_ml:2000,xp_awarded:10,xp_revoked:0} as never
   if(path==='/api/economy/purchase')return bought as never
   return null
 })
 render(<App/>)
 fireEvent.click(screen.getByRole('button',{name:'Профиль'}))
 await screen.findByRole('button',{name:'Награды и развитие'})
 fireEvent.click(screen.getByRole('button',{name:'Главная'}))
 fireEvent.click(screen.getByRole('button',{name:/Добавить воды,/}))
 await waitFor(()=>expect(activateCalls).toBe(2))
 fireEvent.click(screen.getByRole('button',{name:'Профиль'}))
 fireEvent.click(screen.getByRole('button',{name:'Награды и развитие'}))
 fireEvent.click(screen.getByRole('button',{name:'Магазин оформления'}))
 fireEvent.click(screen.getByRole('button',{name:'Купить Северное сияние за 20 алмазов'}))
 expect(await screen.findByRole('img',{name:'Доступно 0 алмазов'})).toBeTruthy()
 await act(async()=>release(updated))
 expect(screen.getByRole('img',{name:'Доступно 0 алмазов'})).toBeTruthy()
 expect(screen.getByRole('button',{name:'Применить'})).toBeTruthy()
})

test.each([0,25])('achievement details state the actual XP for a stage: %s',(stage_xp)=>{
 render(<Progress canEdit={false} achievements={[{code:'like_water',icon:'💧',title:'Будь как вода',hint:'Водный баланс',progress:7,target:30,stage:1,stage_xp,unlocked_at:'2026-01-01'}]} freezes={0} body={null} start="awards"/>)
 fireEvent.click(screen.getByRole('button',{name:/Будь как вода/}))
 const dialog=screen.getByRole('dialog',{name:'Достижение: Будь как вода'})
 expect(dialog.textContent).toContain(stage_xp===0?'Без дополнительного XP':'+25 XP за ступень')
 expect(dialog.textContent).not.toContain('+0 XP')
})
