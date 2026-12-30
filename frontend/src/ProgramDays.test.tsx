import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Workouts from './Workouts'
import { api } from './telegram'
import type { Program } from './types'

vi.mock('./telegram',()=>({api:vi.fn(),postJson:(b:unknown)=>({method:'POST',body:JSON.stringify(b)}),tg:undefined,tgUser:{id:802}}))
vi.mock('./trainingToday',()=>({trainingToday:vi.fn(async()=>null)}))
beforeEach(()=>{vi.mocked(api).mockReset();vi.mocked(api).mockResolvedValue(null);localStorage.removeItem('setly-active-workout:802')})
afterEach(cleanup)

const program:Program={id:1,name:'PPL',goal:'Масса',level:'intermediate',days_per_week:3,description:null,
  days:[{id:11,day_name:'Push',day_order:1,estimated_minutes:30,exercises:[{exercise_id:7,name:'Жим штанги лежа',sets:2,reps:'6-8',rest_seconds:60,notes:null}]},
  {id:12,day_name:'Legs',day_order:2,exercises:[{exercise_id:8,name:'Приседания со штангой',sets:3,reps:'6-8',rest_seconds:90,notes:null},{exercise_id:9,name:'Неизвестное упражнение',sets:2,reps:'10-12',rest_seconds:30,notes:null}]}]}
function openDays(p=program){
  render(<Workouts programs={[p]} logs={[]} programId={p.id} onSelectProgram={vi.fn()} canEdit onChanged={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Меню тренера'}));fireEvent.click(screen.getByRole('button',{name:'Дни программы'}))
  return screen.getByRole('region',{name:'Дни программы'})
}

test('shows standalone planned day page with all days, exact set and exercise totals, chart and a next-day marker',()=>{
  const page=openDays()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(within(page).getByRole('heading',{name:'Дни программы'})).toBeTruthy()
  const metrics=within(page).getByRole('group',{name:'Объём плана'})
  expect(metrics.textContent).toContain('2тренировки')
  expect(metrics.textContent).toContain('3упражнения')
  expect(metrics.textContent).toContain('7подходов')
  const chart=within(page).getByRole('group',{name:'Подходы по дням'})
  expect(within(chart).getByText('2 подхода')).toBeTruthy();expect(within(chart).getByText('5 подходов')).toBeTruthy()
  const first=within(page).getByRole('article',{name:'Push'})
  const second=within(page).getByRole('article',{name:'Legs'})
  expect(within(first).getByText('Следующая по плану')).toBeTruthy()
  expect(within(second).queryByText('Следующая по плану')).toBeNull()
  expect(within(first).getByText('≈ 30 мин')).toBeTruthy();expect(within(second).queryByText(/мин/)).toBeNull()
  expect(within(within(first).getByLabelText('Основные мышцы')).getByText('Грудь')).toBeTruthy()
  expect(within(second).getByText(/нет данных о мышцах/)).toBeTruthy()
  expect(vi.mocked(api).mock.calls.some(([path,init])=>path==='/api/workout-logs'&&init?.method==='POST')).toBe(false)
  fireEvent.click(within(page).getByRole('button',{name:'Назад к тренеру'}))
  expect(screen.getByRole('region',{name:'Твой тренер'})).toBeTruthy()
})

test('viewing a day does not begin a workout, explicit action starts selected day',()=>{
  const page=openDays({...program,cycle:{weeks:4,completed_rounds:0,next_day_id:12}})
  const second=within(page).getByRole('article',{name:'Legs'})
  expect(within(second).getByText('Следующая по плану')).toBeTruthy()
  fireEvent.click(within(second).getByText('Состав тренировки'))
  expect(within(second).getByText('Приседания со штангой')).toBeTruthy()
  expect(vi.mocked(api).mock.calls.some(([path,init])=>path==='/api/workout-logs'&&init?.method==='POST')).toBe(false)
  fireEvent.click(within(second).getByRole('button',{name:'Начать Legs'}))
  expect(screen.queryByRole('region',{name:'Дни программы'})).toBeNull()
  expect(screen.getByRole('button',{name:'Заменить упражнение Приседания со штангой'})).toBeTruthy()
})
