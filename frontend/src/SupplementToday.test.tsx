import { act,cleanup,fireEvent,render,screen,within } from '@testing-library/react'
import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest'
import { api } from './telegram'
import { emptyHealth,localHealthDay,readHealth,recordSlot,todayPlan,updateHealth,type SupplementPlan } from './healthPreviewState'
import Home from './Home'
import Habits from './Habits'
import HealthPreview from './HealthPreview'

vi.mock('./telegram', async importOriginal=>({...await importOriginal<typeof import('./telegram')>(),tgUser:{id:-961},tg:undefined,api:vi.fn(async()=>null)}))

const plans:SupplementPlan[]=[
  {id:'one',name:'Тест A',dose:'1 условная порция',slots:['morning','evening']},
  {id:'two',name:'Тест B',dose:'2 условные порции',slots:['morning']},
]
const devId=-961
const seed=()=>updateHealth(devId,()=>({...emptyHealth(),consent:true,supplements:plans}))
const stats=()=>todayPlan(readHealth(devId),localHealthDay())
beforeEach(()=>{sessionStorage.clear();localStorage.clear();vi.clearAllMocks();vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(2026,11,24,12))})
afterEach(()=>{cleanup();vi.useRealTimers()})

describe('dev-only supplement completion',()=>{
 it('denies real accounts and no-consent state, without any generated record',()=>{
  expect(updateHealth(20,()=>({...emptyHealth(),consent:true}))).toBe(false)
  recordSlot(devId,localHealthDay(),'morning')
  expect(sessionStorage.length).toBe(0)
  seed();expect(readHealth(-962).consent).toBe(false)
 })
 it('counts unique plan × slot, idempotent bulk check, undo, midnight rollover',()=>{
  seed();const today=localHealthDay()
  expect([stats().done,stats().total,stats().habitDone]).toEqual([0,3,false])
  recordSlot(devId,today,'morning','one')
  recordSlot(devId,today,'morning','one')
  expect(readHealth(devId).intakes).toHaveLength(1)
  expect(stats().habitDone).toBe(false)
  recordSlot(devId,today,'morning')
  recordSlot(devId,today,'morning')
  expect([stats().done,stats().total]).toEqual([2,3])
  recordSlot(devId,today,'evening')
  expect(stats().habitDone).toBe(true)
  recordSlot(devId,today,'morning','one',true)
  expect([stats().done,stats().habitDone]).toEqual([2,false])
  recordSlot(devId,today,'morning','one')
  vi.setSystemTime(new Date(2026,11,25,1))
  expect([stats().done,stats().total,stats().habitDone]).toEqual([0,3,false])
  expect(recordSlot(devId,today,'morning')).toBe(false)
  expect(readHealth(devId).intakes).toHaveLength(3)
 })
 it('plan edits keep actual prior-mark snapshot, new slots incomplete, removed slots not counted, clear resets',()=>{
  seed();const day=localHealthDay();recordSlot(devId,day,'morning')
  updateHealth(devId,s=>({...s,supplements:[{...plans[0],dose:'Изменённый текст',slots:['morning','night'] as const},plans[1]]}))
  expect([stats().done,stats().total,stats().habitDone]).toEqual([2,3,false])
  expect(stats().groups[0].rows[0].intake?.dose).toBe('1 условная порция')
  recordSlot(devId,day,'evening')
  expect(readHealth(devId).intakes).toHaveLength(2)
  recordSlot(devId,day,'night')
  expect(stats().habitDone).toBe(true)
  updateHealth(devId,s=>({...s,supplements:[plans[1]]}))
  expect([stats().done,stats().total]).toEqual([1,1])
  expect(readHealth(devId).intakes).toHaveLength(3)
  updateHealth(devId,()=>emptyHealth())
  expect([stats().done,stats().total,stats().habitDone]).toEqual([0,0,false])
  expect(sessionStorage.getItem('nextly-health-preview-v1:-961')).toBeNull()
 })
 it('home and habit screens synchronize live; read-only derived habit does not issue any server tick',()=>{
  seed()
  render(<><Home name="Тест" level={1} streak={0} targets={{calories:2000,protein:100,fat:70,carbs:200}} day={{date:localHealthDay(),items:[],totals:{kcal:2000,protein_g:100,fat_g:70,carbs_g:200}}} logs={[]} water={{ml:2000,goal_ml:2000}} aiEnabled={false} canEdit onFood={()=>{}} onNutrition={()=>{}} onWorkouts={()=>{}} onWater={()=>{}} onHabits={()=>{}} habitsDone={[0,0]}/>
  <Habits onBack={()=>{}} habits={[]} onChange={vi.fn()}/></>)
  expect(screen.getByRole('button',{name:/Прогресс дня: 67%/})).toBeTruthy()
  expect(screen.getByRole('status',{name:'БАДы (демо): не выполнено, 0 из 3 приёмов'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'БАДы: подробнее'}))
  const sheet=screen.getByRole('region',{name:'БАДы сегодня'})
  fireEvent.click(within(sheet).getByRole('button',{name:'Отметить: Тест A, Утро'}))
  expect(screen.getByRole('status',{name:'БАДы (демо): не выполнено, 1 из 3 приёмов'})).toBeTruthy()
  fireEvent.click(within(sheet).getByRole('button',{name:'Отметить все: Утро'}))
  fireEvent.click(within(sheet).getByRole('button',{name:'Отметить все: Вечер'}))
  expect(screen.getByRole('status',{name:'БАДы (демо): выполнено, 3 из 3 приёмов'})).toBeTruthy()
  fireEvent.click(screen.getAllByRole('button',{name:'На главную'})[0])
  expect(screen.getByRole('button',{name:/Прогресс дня: 100%/})).toBeTruthy()
  expect(vi.mocked(api).mock.calls.some(c=>String(c[0]).includes('/api/habits'))).toBe(false)
  act(()=>{vi.setSystemTime(new Date(2026,11,25,1));window.dispatchEvent(new Event('focus'))})
  expect(screen.getByRole('status',{name:'БАДы (демо): не выполнено, 0 из 3 приёмов'})).toBeTruthy()
 })
 it('replaces exact existing legacy manual vitamin habits and blocks recreating them in local mock only',()=>{
  seed()
  const habits=[{id:1,title:'Витамины',emoji:'💊',done:true,streak:4},{id:2,title:'Приём БАДов',emoji:'💊',done:true,streak:1}]
  render(<><Home name="Тест" level={1} streak={0} targets={{calories:2000,protein:100,fat:70,carbs:200}} day={{date:localHealthDay(),items:[],totals:{kcal:2000,protein_g:100,fat_g:70,carbs_g:200}}} logs={[]} water={{ml:2000,goal_ml:2000}} aiEnabled={false} canEdit onFood={()=>{}} onNutrition={()=>{}} onWorkouts={()=>{}} onWater={()=>{}} onHabits={()=>{}} habitsDone={[2,2]} habits={habits}/>
  <Habits onBack={()=>{}} habits={habits} onChange={vi.fn()}/></>)
  expect(screen.getByRole('button',{name:/Прогресс дня: 67%/})).toBeTruthy()
  expect(screen.getByRole('button',{name:'Привычки: подробнее'}).textContent).toContain('0 / 1')
  expect(screen.queryByRole('button',{name:'Витамины'})).toBeNull()
  expect(screen.queryByRole('button',{name:'Приём БАДов'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Изменить'}))
  expect(screen.queryByRole('button',{name:/Витамины/})).toBeNull()
  fireEvent.change(screen.getByRole('textbox',{name:'Своя привычка'}),{target:{value:'Прием БАДов'}})
  expect((screen.getByRole('button',{name:'Добавить'}) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText('БАДы уже отслеживаются автоматически')).toBeTruthy()
  expect(vi.mocked(api).mock.calls.some(c=>String(c[0]).includes('/api/habits'))).toBe(false)
  fireEvent.click(screen.getByRole('button',{name:'Готово'}))
  act(()=>{updateHealth(devId,()=>emptyHealth())})
  expect(screen.getByRole('button',{name:/Витамины/})).toBeTruthy()
  expect(screen.getByRole('button',{name:/Приём БАДов/})).toBeTruthy()
  expect(screen.getByRole('button',{name:'Привычки: подробнее'}).textContent).toContain('2 / 2')
  expect(screen.queryByRole('status',{name:/БАДы \(демо\)/})).toBeNull()
 })
 it('health profile clear deletes plans, labs and every local mark',()=>{
  seed();recordSlot(devId,localHealthDay(),'morning')
  render(<HealthPreview devId={devId} onBack={()=>{}}/>)
  fireEvent.click(screen.getByRole('button',{name:'БАДы'}))
  expect(screen.getByRole('button',{name:'Снять отметку: Тест A, Утро'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Данные и конфиденциальность'}))
  fireEvent.click(screen.getByRole('button',{name:'Очистить записи'}))
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Удалить'}))
  expect(readHealth(devId).intakes).toHaveLength(0);expect(stats().total).toBe(0)
  expect(screen.queryByRole('button',{name:'Снять отметку: Тест A, Утро'})).toBeNull()
 })
})
