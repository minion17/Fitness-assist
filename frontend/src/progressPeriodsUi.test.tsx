import {cleanup,fireEvent,render,screen,within,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import Progress from './Progress'
import type {Day} from './stats'
const {api}=vi.hoisted(()=>({api:vi.fn()}))
vi.mock('./telegram',()=>({api,tgUser:{id:875},tg:undefined,postJson:(b:unknown)=>({method:'POST',body:JSON.stringify(b)})}))
vi.mock('./story',()=>({canStory:()=>false,shareStory:vi.fn()}))
const row=(date:string,kcal:number,food_logged=true):Day=>({date,kcal,food_logged,goal:2000,protein:100,fat:50,carbs:150,water_ml:1000,workouts:1})
const days=[row('2026-10-01',1000),row('2026-11-01',1500),row('2026-12-02',1000),row('2026-12-08',2000),row('2026-12-09',0,false),row('2026-12-23',2500)]
const stats={days,goal:{calories:2000,protein:100,fat:60,carbs:250,water_ml:2000},weight:[],exercises:[]}
beforeEach(()=>{vi.setSystemTime(new Date(2026,11,24,12));sessionStorage.clear();localStorage.clear();api.mockReset();api.mockImplementation(async (path:string)=>path.startsWith('/api/stats')?stats:null)})
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks()})
const setup=()=>render(<Progress canEdit achievements={[]} freezes={0} body={null} />)
const choose=(label:string)=>{const group=within(screen.getByRole('group',{name:'Период'}));fireEvent.click(group.getAllByRole('button')[0]);fireEvent.click(group.getByRole('button',{name:label}))}
it('month starts with calendar weeks, selecting a week recalculates totals and chart; future week disabled',async()=>{
 setup();await screen.findByText('Калории в среднем');expect(api).toHaveBeenCalledWith('/api/stats?days=24')
 const cal=within(screen.getByRole('region',{name:'Календарь прогресса'}))
 expect(cal.getAllByRole('button',{name:/я неделя:/})).toHaveLength(5)
 expect(screen.getByRole('group',{name:'Недели месяца'}).querySelectorAll('.week-day svg')).toHaveLength(5)
 expect((cal.getByRole('button',{name:/5-я неделя/}) as HTMLButtonElement).disabled).toBe(true)
 fireEvent.click(cal.getByRole('button',{name:/2-я неделя/}))
 expect(screen.getByText('2-я неделя: 7 дек. – 13 дек. · итоги ниже')).toBeTruthy()
 const tile=screen.getByText('Калории в среднем').parentElement!;expect(tile.textContent).toContain('2 000')
 expect(screen.getByText('по дням')).toBeTruthy()
 fireEvent.click(cal.getByRole('button',{name:'Весь период'}));expect(screen.getByText('по неделям')).toBeTruthy()
})
it('week is Monday to Sunday, year displays twelve months, quarter three; switching resets selection',async()=>{
 setup();await screen.findByText('Калории в среднем');choose('Неделя')
 const group=screen.getByRole('group',{name:'Дни недели'});expect(within(group).getAllByRole('button')).toHaveLength(7)
 expect((within(group).getByRole('button',{name:/Пятница/}) as HTMLButtonElement).disabled).toBe(true)
 choose('3 месяца');expect(within(screen.getByRole('group',{name:'Месяцы'})).getAllByRole('button')).toHaveLength(3)
 choose('Год');expect(within(screen.getByRole('group',{name:'Месяцы'})).getAllByRole('button')).toHaveLength(12)
 expect(screen.getByRole('group',{name:'Месяцы'}).querySelectorAll('.week-day svg')).toHaveLength(12)
 await waitFor(()=>expect(api).toHaveBeenCalledWith('/api/stats?days=358'))
})
it('uses one section switch and makes the month story icon-only after opening it',async()=>{
 setup();const nav=within(screen.getByRole('group',{name:'Раздел'}));expect(nav.getAllByRole('button')).toHaveLength(1)
 fireEvent.click(nav.getByRole('button',{name:'Мой прогресс'}));expect(nav.getByRole('button',{name:'Челлендж'})).toBeTruthy();expect(nav.getByRole('button',{name:'Лига'})).toBeTruthy();expect(nav.getByRole('button',{name:'Друзья'})).toBeTruthy()
 const wrap=screen.getByRole('button',{name:'Твой декабрь'});expect(wrap.textContent).toContain('Твой декабрь');fireEvent.click(wrap);expect(wrap.textContent).not.toContain('Твой декабрь');await screen.findByText('Не получилось загрузить итоги. Проверь связь');fireEvent.click(screen.getByRole('button',{name:'Закрыть'}));expect(screen.getByRole('button',{name:'Твой декабрь'})).toBeTruthy()
})
