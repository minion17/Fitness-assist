import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Library, { type LibExercise } from './Library'
import type { ProfileData } from './profile'
const api = vi.hoisted(() => vi.fn())
vi.mock('./telegram', () => ({ api, publicGet: api, haptic: vi.fn() }))
afterEach(cleanup)
const e = (id: number, name: string, muscle: string, unit: 'seconds' | 'reps' = 'reps'): LibExercise => ({ id, name, primary: [muscle], secondary: [], equipment: [], is_bodyweight: true, difficulty: 'beginner', category: 'strength', mechanic: 'compound', images: [], description: null, unit })
const catalog = [e(1, 'Жим', 'shoulders'), e(2, 'Жим стоя', 'shoulders'), e(3, 'Удержание рук', 'shoulders', 'seconds'), e(4, 'Молотки', 'biceps'), e(5, 'Сгибание рук', 'biceps'), e(6, 'Отжимания узкие', 'triceps'), e(7, 'Разгибание рук', 'triceps'), { ...e(8, 'Жим в машине', 'shoulders'), equipment: ['Тренажёр'] }]
const profile = { goal: 'maintenance', equipment: ['bodyweight'], experience: 'beginner', session_minutes: 45 } as ProfileData
async function build(onSave = vi.fn().mockResolvedValue(undefined)) {
  api.mockResolvedValue(catalog)
  render(<Library canEdit profile={profile} mode="build" onClose={vi.fn()} onSaveWorkout={onSave} />)
  for (const name of ['Плечи', 'Бицепс', 'Трицепс']) fireEvent.click(screen.getByRole('button', { name, pressed: false }))
  const choose = screen.getByRole('button', { name: /Подобрать упражнения/ })
  await waitFor(() => expect((choose as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(choose)
  return onSave
}
test('three separate full lists, partial search, equipment reset and tab changes preserve selection', async () => {
  const save = await build()
  expect(screen.queryByRole('tablist')).toBeNull()
  expect(screen.getByRole('button', { name: 'Сохранить и выбрать' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Добавить упражнение/ }))
  expect(screen.getAllByRole('tab')).toHaveLength(3)
  for (const name of ['Плечи', 'Бицепс', 'Трицепс']) expect(screen.getByRole('region', { name: `Рекомендации: ${name}` })).toBeTruthy()
  const before = document.querySelectorAll('[aria-label^="Рекомендации:"] .lib-row').length
  fireEvent.click(screen.getByRole('tab', { name: 'Бицепс' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Поиск: Бицепс' }), { target: { value: 'МОЛОТК' } })
  expect(within(screen.getByRole('tabpanel')).getByText('Молотки')).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: 'Трицепс' }))
  expect(document.querySelectorAll('[aria-label^="Рекомендации:"] .lib-row')).toHaveLength(before)
  fireEvent.click(screen.getByRole('tab', { name: 'Плечи' }))
  expect(within(screen.getByRole('tabpanel')).queryByText('Жим в машине')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Снять фильтр оборудования' }))
  expect(within(screen.getByRole('tabpanel')).getByText('Жим в машине')).toBeTruthy()
  fireEvent.change(screen.getByRole('textbox', { name: 'Поиск: Плечи' }), { target: { value: 'не существует' } })
  expect(screen.getByText('Ничего не найдено для этой мышцы и фильтров.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить поиск и фильтры' }))
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и выбрать' }))
  await waitFor(() => expect(save).toHaveBeenCalledOnce())
  expect(save.mock.calls[0][0].days[0].exercises).toHaveLength(before)
})
test('replacement changes one position only and confirms a new time prescription before saving', async () => {
  const save = await build()
  fireEvent.click(screen.getByRole('button', { name: 'Заменить: Жим' }))
  const dialog = screen.getByRole('dialog', { name: 'Заменить: Жим' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Полный список группы' }))
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Поиск замены' }), { target: { value: 'УДЕРЖ' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Удержание рук' }))
  expect(within(dialog).getByRole('alert').textContent).toContain('секунд')
  expect(screen.getByRole('button', { name: 'Заменить: Жим' })).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Подтвердить замену' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и выбрать' }))
  await waitFor(() => expect(save).toHaveBeenCalledOnce())
  const items = save.mock.calls[0][0].days[0].exercises
  expect(items.find((item: { exercise_id: number }) => item.exercise_id === 3)).toMatchObject({ unit: 'seconds', reps: '20-30' })
  expect(items.map((item: { exercise_id: number }) => item.exercise_id).sort()).toEqual([2, 3, 4, 5, 7])
})

test('the replacement list is a themed searchable chooser with full-size inputs and equipment labels', async () => {
  await build()
  fireEvent.click(screen.getByRole('button', {name:'Заменить: Жим'}))
  const dialog=screen.getByRole('dialog',{name:'Заменить: Жим'})
  expect(within(dialog).getByRole('textbox',{name:'Поиск замены'}).closest('.planner-search')).toBeTruthy()
  expect(within(dialog).getByRole('button',{name:'Полный список группы'}).getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(within(dialog).getByRole('button',{name:'Полный список группы'}))
  expect(within(dialog).getByRole('button',{name:'Сходные движения'}).getAttribute('aria-pressed')).toBe('true')
  expect(within(dialog).getByRole('button',{name:'Удержание рук'}).querySelector('.planner-swap-thumb')).toBeTruthy()
})

test('an unavailable catalog photo falls back to an exercise icon rather than a broken image', async () => {
  api.mockResolvedValue([{...e(11, 'Тестовое упражнение', 'triceps'), images:['Example/0.jpg']}])
  render(<Library canEdit={false} profile={profile} mode="browse" onClose={vi.fn()} onSaveWorkout={vi.fn()} />)
  const row=await screen.findByRole('button',{name:/Тестовое упражнение/})
  const img=row.querySelector('img')!
  expect(img).toBeTruthy()
  fireEvent.error(img)
  expect(row.querySelector('img')).toBeNull()
  expect(row.querySelector('.lib-noimg')).toBeTruthy()
})
