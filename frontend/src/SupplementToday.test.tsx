import { act,configure,cleanup,fireEvent,render,screen,waitFor,within } from '@testing-library/react'
import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest'
import { api } from './telegram'
import { emptyHealth,localHealthDay,todayPlan,type SupplementPlan } from './healthPreviewState'
import { healthTestServer } from './healthTestServer'
import Home from './Home'
import Habits from './Habits'
import HealthPreview from './HealthPreview'
configure({asyncUtilTimeout:10000})
const identity=vi.hoisted(()=>({id:-961}))
vi.mock('./telegram', async importOriginal=>({...await importOriginal<typeof import('./telegram')>(),tgUser:identity,tg:{get initData(){return `dev=${identity.id}`}},api:vi.fn()}))
const plans:SupplementPlan[]=[{id:'one',name:'Тест A',dose:'1 условная порция',slots:['morning','evening']},{id:'two',name:'Тест B',dose:'2 условные порции',slots:['morning']}]
const server=healthTestServer(identity),devId=-961
const seed=()=>server.seed({supplements:plans})
const todayHome=(habits:Parameters<typeof Habits>[0]['habits']=[]) => <Home name="Тест" level={1} streak={0} targets={{calories:2000,protein:100,fat:70,carbs:200}} day={{date:localHealthDay(),items:[],totals:{kcal:2000,protein_g:100,fat_g:70,carbs_g:200}}} logs={[]} water={{ml:2000,goal_ml:2000}} aiEnabled={false} canEdit onFood={()=>{}} onNutrition={()=>{}} onWorkouts={()=>{}} onWater={()=>{}} onHabits={()=>{}} habitsDone={[habits.filter(h=>h.done).length,habits.length]} habits={habits}/>
beforeEach(()=>{identity.id=devId;sessionStorage.clear();localStorage.clear();server.clear();vi.mocked(api).mockReset();vi.mocked(api).mockImplementation(server.api);vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(2026,11,24,12))})
afterEach(()=>{cleanup();vi.useRealTimers()})

describe('server-backed supplement test completion',()=>{
 it('derives only current day and active slots from consenting account',()=>{
  const day=localHealthDay(),base={...emptyHealth(),consent:true,supplements:plans},i={planId:'one',slot:'morning' as const,day,at:new Date().toISOString(),name:plans[0].name,dose:plans[0].dose}
  const data={...base,intakes:[i,{...i,planId:'two'},{...i,slot:'evening' as const}]}
  expect(todayPlan(data,day).habitDone).toBe(true);expect(todayPlan({...data,consent:false},day).total).toBe(0);expect(todayPlan(data,'2026-12-25').done).toBe(0)
  const changed=todayPlan({...data,supplements:[{...plans[0],dose:'Новая доза',slots:['morning','night']},plans[1]]},day)
  expect([changed.done,changed.total,changed.habitDone]).toEqual([2,3,false]);expect(changed.groups[0].rows[0].intake?.dose).toBe(plans[0].dose)
 })
 it('home and habits synchronize individual and grouped server marks; no separate server habit tick',async()=>{
  seed();render(<>{todayHome()}<Habits onBack={()=>{}} habits={[]} onChange={vi.fn()}/></>)
  expect(await screen.findByRole('status',{name:'БАДы (демо): не выполнено, 0 из 3 приёмов'})).toBeTruthy()
  await waitFor(()=>expect(screen.getByRole('button',{name:/Прогресс дня: 67%/})).toBeTruthy());fireEvent.click(await screen.findByRole('button',{name:'БАДы: подробнее'}))
  const sheet=await screen.findByRole('region',{name:'БАДы сегодня'});fireEvent.click(within(sheet).getByRole('button',{name:'Отметить: Тест A, Утро'}));expect(await screen.findByRole('status',{name:'БАДы (демо): не выполнено, 1 из 3 приёмов'})).toBeTruthy()
  fireEvent.click(within(sheet).getByRole('button',{name:'Отметить все: Утро'}));expect(await screen.findByRole('status',{name:'БАДы (демо): не выполнено, 2 из 3 приёмов'})).toBeTruthy()
  fireEvent.click(within(sheet).getByRole('button',{name:'Отметить все: Вечер'}));expect(await screen.findByRole('status',{name:'БАДы (демо): выполнено, 3 из 3 приёмов'})).toBeTruthy()
  fireEvent.click(screen.getAllByRole('button',{name:'На главную'})[0]);await waitFor(()=>expect(screen.getByRole('button',{name:/Прогресс дня: 100%/})).toBeTruthy())
  expect(vi.mocked(api).mock.calls.some(c=>String(c[0]).includes('/api/habits'))).toBe(false);expect(vi.mocked(api).mock.calls.every(c=>!String(c[0]).endsWith('/api/health-diary'))).toBe(true)
  act(()=>{vi.setSystemTime(new Date(2026,11,25,1));window.dispatchEvent(new Event('focus'))});expect(await screen.findByRole('status',{name:'БАДы (демо): не выполнено, 0 из 3 приёмов'})).toBeTruthy()
 })
 it('replaces exact manual vitamin habits only in local test and restores them on withdrawal',async()=>{
  seed();const habits=[{id:1,title:'Витамины',emoji:'💊',done:true,streak:4},{id:2,title:'Приём БАДов',emoji:'💊',done:true,streak:1}]
  render(<>{todayHome(habits)}<Habits onBack={()=>{}} habits={habits} onChange={vi.fn()}/></>);await waitFor(()=>expect(screen.getByRole('button',{name:'Привычки: подробнее'}).textContent).toContain('0 / 1'));expect(screen.queryByRole('button',{name:'Витамины'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Изменить'}));fireEvent.change(screen.getByRole('textbox',{name:'Своя привычка'}),{target:{value:'Прием БАДов'}});expect((screen.getByRole('button',{name:'Добавить'}) as HTMLButtonElement).disabled).toBe(true);expect(screen.getByText('БАДы уже отслеживаются автоматически')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Готово'}))
  server.clear();act(()=>window.dispatchEvent(new Event('focus')));await waitFor(()=>expect(screen.getByRole('button',{name:'Привычки: подробнее'}).textContent).toContain('2 / 2'));expect(screen.queryByRole('status',{name:/БАДы \(демо\)/})).toBeNull()
 })
 it('profile clear deletes server plans and every test mark',async()=>{
  seed();const day=localHealthDay();server.seed({supplements:plans,intakes:[{planId:'one',slot:'morning',day,at:new Date().toISOString(),name:plans[0].name,dose:plans[0].dose}]});render(<HealthPreview devId={devId} onBack={()=>{}}/>)
  fireEvent.click(await screen.findByRole('button',{name:'БАДы'}));expect(await screen.findByRole('button',{name:'Снять отметку: Тест A, Утро'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Данные и конфиденциальность'}));fireEvent.click(screen.getByRole('button',{name:'Очистить записи'}));fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Удалить'}));await waitFor(()=>expect(server.read().intakes).toHaveLength(0));expect(server.read().supplements).toHaveLength(0);await waitFor(()=>expect(screen.queryByRole('button',{name:'Снять отметку: Тест A, Утро'})).toBeNull())
 })
})
