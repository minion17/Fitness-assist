import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import ExerciseMotion from './ExerciseMotion'
import KettlebellExercise from './KettlebellExercise'
import { ExercisePlan, ExerciseSteps } from './ExercisePoster'

afterEach(() => { cleanup(); localStorage.removeItem('exercise-view') })
const exercise = { exercise_id: 1, name: 'Приседания со штангой', sets: 3, reps: '8-10', rest_seconds: 120, notes: null }

test('plan distinguishes reps from timed holds and displays units once', () => {
  const { rerender } = render(<ExercisePlan exercise={exercise} />)
  expect(screen.getByText('Повторы').nextElementSibling?.textContent).toBe('8–10')
  for (const reps of ['45-60 сек', '45-60']) {
    rerender(<ExercisePlan exercise={{ ...exercise, reps, unit: reps.includes('сек') ? undefined : 'seconds' }} />)
    expect(screen.getByText('Секунды').nextElementSibling?.textContent).toBe('45–60')
  }
})

test('missing photo leaves the exercise plan and instructions available', () => {
  render(<KettlebellExercise exercise={exercise} onClose={() => {}} />)
  fireEvent.error(screen.getByAltText(/Пример выполнения/))
  fireEvent.error(screen.getByAltText(/Пример выполнения/)) // the other position takes over until it fails too
  expect(screen.queryByAltText(/Пример выполнения/)).toBeNull()
  expect(screen.getByText('8–10')).toBeTruthy()
  expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0)
})

test('empty instructions leave no blank section', () => {
  const { container } = render(<ExerciseSteps text=" " />)
  expect(container.childElementCount).toBe(0)
})

test('keeps the guide open when switching between exercise positions', () => {
  render(<KettlebellExercise exercise={exercise} onClose={() => {}} />)
  const shown = () => screen.getByAltText(/Пример выполнения/).getAttribute('src')
  fireEvent.click(screen.getByRole('button', { name: 'Фото' }))
  const first = screen.getByRole('button', { name: /Исходное/ })
  const second = screen.getByRole('button', { name: /Конечное/ })
  const start = shown()
  fireEvent.click(second)
  expect(second.getAttribute('aria-pressed')).toBe('true')
  expect(shown()).not.toBe(start)
  expect(screen.getByText('8–10')).toBeTruthy()
  fireEvent.click(first)
  expect(first.getAttribute('aria-pressed')).toBe('true')
  expect(shown()).toBe(start)
})

test('the movement plays through its phases once the pictures are loaded, and the phases to pick from appear only for photos', () => {
  vi.useFakeTimers()
  try {
    render(<ExerciseMotion name="Скручивания" frames={['a_1', 'a_2', 'a_3', 'a_2']} />)
    const shown = () => screen.getByAltText(/Пример выполнения/).getAttribute('src')
    act(() => { vi.advanceTimersByTime(5000) })
    expect(shown()).toBe('a_1') // nothing flickers while a phase is still loading
    document.querySelectorAll('.exercise-motion img').forEach((i) => fireEvent.load(i))
    const seen = [shown()]
    for (let i = 0; i < 4; i++) { act(() => { vi.advanceTimersByTime(950) }); seen.push(shown()) }
    expect(seen).toEqual(['a_1', 'a_2', 'a_3', 'a_2', 'a_1'])
    expect(screen.queryByRole('button', { name: 'Фаза 3' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Фото' }))
    fireEvent.click(screen.getByRole('button', { name: 'Фаза 3' }))
    act(() => { vi.advanceTimersByTime(5000) })
    expect(shown()).toBe('a_3')
  } finally { vi.useRealTimers() }
})

test('the choice between photo and video is kept for the next exercise', () => {
  const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')
  const first = render(<ExerciseMotion name="Скручивания" frames={['a_1', 'a_2']} />)
  expect(pressed('Видео')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: 'Фото' }))
  first.unmount()
  const next = render(<ExerciseMotion name="Планка с касанием" frames={['b_1', 'b_2']} />)
  expect(pressed('Фото')).toBe('true')
  next.unmount()
  localStorage.removeItem('exercise-view')
  render(<ExerciseMotion name="Планка" frames={['c_1']} />)
  expect(screen.queryByRole('button', { name: 'Видео' })).toBeNull() // one picture: nothing to play
})

test('a tap opens the photo on the whole screen; closing it leaves the exercise card open', () => {
  const close = vi.fn()
  render(<KettlebellExercise exercise={exercise} onClose={close} />)
  fireEvent.click(screen.getByRole('button', { name: 'Увеличить изображение' }))
  expect(screen.getByRole('dialog', { name: /Фото: Приседания/ })).toBeTruthy()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('dialog', { name: /Фото:/ })).toBeNull()
  expect(close).not.toHaveBeenCalled()
})

test('muscle roles use catalog categories rather than invented percentages', () => {
  render(<KettlebellExercise exercise={{...exercise, name:'Жим штанги лежа'}} onClose={() => {}} />)
  const roles=screen.getByRole('group',{name:'Роль мышц'})
  expect(roles.textContent).toContain('Основные')
  expect(roles.textContent).toContain('Дополнительные')
  expect(screen.getByText(/доля нагрузки не измерена/i)).toBeTruthy()
  expect(screen.queryByText(/\d+%/)).toBeNull()
})

test('whitespace-only recommendation leaves no empty panel', async () => {
  const { ExerciseNote } = await import('./ExercisePoster')
  const { container } = render(<ExerciseNote text="  " />)
  expect(container.childElementCount).toBe(0)
})

test('new text-only mobility guide displays actual instruction, never a borrowed photo', () => {
  render(<KettlebellExercise exercise={{...exercise, name:'Мобильность голеностопа · колено к стене'}} onClose={() => {}} />)
  expect(screen.getByText(/Встань лицом к стене/)).toBeTruthy()
  expect(screen.getByText(/Не пружинь/)).toBeTruthy()
  expect(screen.queryByAltText(/Пример выполнения/)).toBeNull()
})
