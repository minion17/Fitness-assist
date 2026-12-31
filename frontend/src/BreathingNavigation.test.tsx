import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import Workouts from './Workouts'
import {api} from './telegram'
import type {Program} from './types'
vi.mock('./trainingToday',()=>({trainingToday:vi.fn(async()=>null)}))
vi.mock('./telegram',()=>({api:vi.fn(),postJson:(b:unknown)=>({method:'POST',body:JSON.stringify(b)}),publicGet:vi.fn(),tg:undefined,tgUser:{id:802}}))
beforeEach(()=>{vi.mocked(api).mockResolvedValue(null);localStorage.removeItem('setly-active-workout:802')})
afterEach(()=>{cleanup();vi.clearAllMocks()})
const program:Program={id:1,name:'PPL',goal:'Масса',level:'intermediate',days_per_week:3,description:null,
  days:[{id:11,day_name:'Push',day_order:1,exercises:[{exercise_id:7,name:'Жим штанги лежа',sets:2,reps:'6-8',rest_seconds:0,notes:null}]}]}
it('opens breathing as full page from coach and returns to same menu without writes',()=>{
  const changed=vi.fn()
  render(<Workouts programs={[program]} logs={[]} programId={1} onSelectProgram={vi.fn()} canEdit onChanged={changed}/>)
  fireEvent.click(screen.getByRole('button',{name:'Меню тренера'}))
  fireEvent.click(screen.getByRole('button',{name:'Дыхательные практики'}))
  expect(screen.getByRole('heading',{name:'Дыхательные практики'})).toBeTruthy()
  expect(screen.queryByRole('heading',{name:'Твой тренер'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Начать'}))
  fireEvent.click(screen.getByRole('button',{name:'Назад'}))
  expect(screen.getByRole('heading',{name:'Твой тренер'})).toBeTruthy()
  expect(vi.mocked(api).mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0)
  expect(changed).not.toHaveBeenCalled()
})
it('can open without selecting strength program and returns to starter',()=>{
  render(<Workouts programs={[program]} logs={[]} programId={null} onSelectProgram={vi.fn()} canEdit={false} onChanged={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Дыхательные практики'}))
  expect(screen.getByRole('heading',{name:'Дыхательные практики'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Назад'}))
  expect(screen.getByRole('button',{name:'Дыхательные практики'})).toBeTruthy()
})
