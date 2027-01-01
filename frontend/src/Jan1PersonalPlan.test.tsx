import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import TrainingIntentPreview from './TrainingIntentPreview'
import ProgramPassport from './ProgramPassport'
import type {Program} from './types'
import {api} from './telegram'
import {GoalPath} from './App'
import type {ProfileData} from './profile'
vi.mock('./telegram',async importOriginal=>({...await importOriginal<typeof import('./telegram')>(),api:vi.fn(),postJson:(body:unknown)=>({method:'POST',body:JSON.stringify(body)})}))
afterEach(()=>{cleanup();vi.clearAllMocks()})
const button=(name:string)=>fireEvent.click(screen.getByRole('button',{name}))
const next=()=>button('Далее')
const prior=()=>button('Назад')
const start=()=>{button('Уточнить цели'); next()}
const profile:ProfileData={sex:'male',birth_year:1995,height_cm:180,weight_kg:90,activity:'moderate',goal:'fat_loss',body_now:4,body_target:2,weight_goal_start_kg:90,target_weight_kg:88}
it('gives the current exercise a proper aligned heading and both supplemental panels a focused expandable heading',()=>{
 render(<TrainingIntentPreview profileGoal="maintenance" initialIntake={{priority:'bench',benchmarks:{bench:{weight_kg:100,reps:6}}}} onSave={vi.fn()}/>)
 start()
 expect(screen.getByRole('heading',{name:'Жим лёжа',level:3})).toBeTruthy()
 for(const name of ['Другой спорт и текущая нагрузка','Задать измеримую цель']){
   const summary=screen.getByText(name).closest('summary')!
   expect(summary.querySelector('svg')).toBeTruthy()
   expect(summary.closest('details')?.open).toBe(false)
 }
})
it('collects equipment in focused ordered steps; back preserves selections and only confirmed machines enter the plan',async()=>{
 vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',cycle_weeks:8,explanation:'План',days:[]})
 render(<TrainingIntentPreview profileGoal="maintenance" onSave={vi.fn()}/>)
 start();next()
 expect(screen.getByRole('heading',{name:'Веса и оборудование'})).toBeTruthy()
 expect(screen.queryByRole('checkbox',{name:'Турник'})).toBeNull()
 expect(screen.queryByRole('radio',{name:'Много'})).toBeNull()
 fireEvent.click(screen.getByRole('checkbox',{name:'Гиря'}));next()
 expect(screen.getByRole('heading',{name:'Свой вес и аксессуары'})).toBeTruthy()
 fireEvent.click(screen.getByRole('checkbox',{name:'Турник'}));prior()
 expect(screen.getByRole('checkbox',{name:'Гиря'})).toHaveProperty('checked',true)
 next();expect(screen.getByRole('checkbox',{name:'Турник'})).toHaveProperty('checked',true);next()
 expect(screen.queryByRole('checkbox',{name:'Жим ногами'})).toBeNull()
 fireEvent.click(screen.getByRole('radio',{name:'Много'}))
 expect(screen.queryByRole('checkbox',{name:'Жим ногами'})).toBeNull();next()
 fireEvent.click(screen.getByRole('checkbox',{name:'Жим ногами'}));next()
 expect(screen.getByRole('heading',{name:'Шаг увеличения веса'})).toBeTruthy();next()
 expect(screen.getByRole('heading',{name:'Твой ритм'})).toBeTruthy();button('Показать план')
 await screen.findByRole('heading',{name:'Твой план'})
 expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string)).toMatchObject({equipment:['Гиря','Гири','Турник'],machine_access:{level:'many',types:['leg_press']}})
})
it('offers repetitions of the whole plan with an honest estimate rather than ambiguous rounds or false deadlines',()=>{
 render(<TrainingIntentPreview profileGoal="maintenance" initialRequest={{goal:'maintain',priority:'none',equipment:[],benchmarks:{},cycle_weeks:8,schedule:{kind:'7_7',anchor:'2027-01-01',sessions:3}}} onSave={vi.fn()}/>)
 start();next();next();next();next()
 expect(screen.getByRole('heading',{name:'Твой ритм'})).toBeTruthy()
 expect(screen.getByRole('radiogroup',{name:'Сколько раз пройти программу'})).toBeTruthy()
 expect(screen.getByText(/24 занятия до пересмотра/)).toBeTruthy()
 expect(screen.getByText(/около 16 календарных недель/)).toBeTruthy()
 fireEvent.click(screen.getByRole('radio',{name:'4 повторения плана'}))
 expect(screen.getByText(/12 занятий до пересмотра/)).toBeTruthy()
 expect(screen.getByText(/около 8 календарных недель/)).toBeTruthy()
})
it('shows schedule composition, range of planned session lengths and exact session total without a promised outcome',async()=>{
 vi.mocked(api).mockResolvedValue({goal_label:'Снизить долю жира',explanation:'План',cycle_weeks:4,schedule:{kind:'weekly',weekdays:[0,3]},schedule_dates:['2027-01-04','2027-01-07'],days:[{name:'День A',estimated_minutes:32,exercises:[]},{name:'День B',estimated_minutes:43,exercises:[]}]})
 render(<TrainingIntentPreview profileGoal="fat_loss" onSave={vi.fn()}/>)
 start();next();next();next();next();button('Показать план')
 const poster=await screen.findByRole('region',{name:'Постер программы'})
 expect(within(poster).getByText('32–43')).toBeTruthy()
 expect(within(poster).getByText('8')).toBeTruthy()
 expect(within(poster).getByRole('group',{name:'Недельный график'})).toBeTruthy()
 expect(within(poster).getByText(/ориентир, не срок достижения цели/i)).toBeTruthy()
})
it('saved program clearly distinguishes full passes, recorded sessions, and the planned duration',()=>{
 const p:Program={id:1,name:'QA',goal:'maintain',level:'advanced',days_per_week:2,description:'Проверенный план',days:[{id:1,day_order:1,day_name:'Жим',estimated_minutes:30,exercises:[]},{id:2,day_order:2,day_name:'Ноги',estimated_minutes:45,exercises:[]}],cycle:{weeks:4,completed_rounds:1,next_day_id:2,completed_by_day:{1:2,2:1}},schedule:{kind:'weekly',weekdays:[0,3],next_date:'2027-01-05'}}
 render(<ProgramPassport title="Мой план · QA" program={p}/>)
 expect(screen.getByText('30–45')).toBeTruthy()
 expect(screen.getByText('3 из 8 · 38%')).toBeTruthy()
 expect(screen.getByRole('group',{name:'Недельный график'})).toBeTruthy()
 expect(screen.getByText(/Один полный проход программы/i)).toBeTruthy()
})
it('compares actual current and chosen target weight in a labelled graphic, not a fictional trend',()=>{
 render(<GoalPath data={profile} weights={[]}/>)
 const chart=screen.getByRole('img',{name:'Сравнение текущего и целевого веса'})
 expect(chart).toBeTruthy()
 expect(screen.getByText(/Иллюстрация цели, не прогноз/)).toBeTruthy()
 expect(screen.getByRole('progressbar',{name:'Путь к цели по весу'})).toHaveProperty('ariaValueNow','0')
})
