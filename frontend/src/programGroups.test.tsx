import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Workouts from './Workouts'
import type { Program } from './types'

afterEach(cleanup)
const makeProgram = (id: number, name: string, level: string): Program => ({ id, name, level, goal: '', days_per_week: 2, description: null, days: [{ id, day_name: 'День 1', day_order: 1, exercises: [] }] })

test('готовые программы сгруппированы по уровню и доступны для просмотра', () => {
  const select = vi.fn()
  render(<Workouts programs={[makeProgram(1, 'Дом', 'beginner'), makeProgram(2, 'Гиря', 'intermediate'), makeProgram(3, 'Неизвестная', 'other')]} logs={[]} programId={null} onSelectProgram={select} canEdit={false} onChanged={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Программы' }))
  for (const title of ['Для новичков', 'Средний уровень', 'Другие программы']) expect(screen.getByText(title)).toBeTruthy()
  expect(screen.queryByText('Для опытных')).toBeNull() // no programs of that level: no empty row
  const beginner = screen.getByText('Для новичков').closest('details')!
  const middle = screen.getByText('Средний уровень').closest('details')!
  expect(beginner.open).toBe(false)
  expect(within(beginner).getByText('Дом')).toBeTruthy()
  expect(within(middle).getByText('Гиря')).toBeTruthy()
  fireEvent.click(within(beginner).getByText('Для новичков'))
  fireEvent.click(within(beginner).getByRole('button', { name: 'Посмотреть тренировки' }))
  expect(screen.getByText('День 1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать программу' }))
  expect(select).toHaveBeenCalledWith(1)
})


test('without a confirmed recommendation, only equipment-free demo starter is suggested', () => {
  const select = vi.fn()
  render(<Workouts programs={[makeProgram(1, 'Гиря · всё тело', 'beginner'), makeProgram(2, 'Тренажёрный зал · всё тело', 'beginner'), makeProgram(3, 'Домашняя тренировка (без инвентаря)', 'beginner')]} logs={[]} programId={null} onSelectProgram={select} canEdit={false} onChanged={() => {}} />)
  const picks = screen.getByRole('region', { name: 'С чего начать' })
  expect(within(picks).getAllByRole('button')).toHaveLength(1)
  expect(within(picks).queryByText('Гиря')).toBeNull()
  expect(within(picks).queryByText('Тренажёрный зал')).toBeNull()
  fireEvent.click(within(picks).getByRole('button', { name: /Домашняя тренировка/ }))
  expect(select).not.toHaveBeenCalled()
  expect(screen.getByText('День 1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  expect(select).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  fireEvent.click(within(screen.getByRole('region', { name: 'С чего начать' })).getByRole('button', { name: /Домашняя тренировка/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать программу' }))
  expect(select).toHaveBeenCalledExactlyOnceWith(3)
})

test('saved adaptive program carries its rationale and limitations in the existing trainer menu',()=>{
  const p:Program={...makeProgram(4,'Мой план','beginner'),goal:'nextly_adaptive_v1',description:'Силовые упражнения с запасом.',
    training_context:{origin:'verified_preview',request:{goal:'maintain',priority:'none',equipment:[]},
      quality:{status:'limited',sets_per_rotation:{press:4},limitations:[{code:'missing_pull',message:'Нет доступной тяги спины.'}]}}}
  render(<Workouts programs={[p]} logs={[]} programId={p.id} onSelectProgram={vi.fn()} canEdit={false} onChanged={()=>{}} />)
  fireEvent.click(screen.getByRole('button',{name:'Меню тренера'}))
  fireEvent.click(screen.getByRole('button',{name:'О программе'}))
  const dialog=screen.getByRole('dialog',{name:'Почему такая программа'})
  expect(within(dialog).getByText('Силовые упражнения с запасом.')).toBeTruthy()
  expect(within(dialog).getByText('Нет доступной тяги спины.')).toBeTruthy()
})
