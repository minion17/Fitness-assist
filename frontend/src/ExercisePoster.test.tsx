import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import KettlebellExercise from './KettlebellExercise'
import { ExercisePlan, ExerciseSteps } from './ExercisePoster'

afterEach(cleanup)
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
  const image = screen.getByAltText(/Пример выполнения/)
  fireEvent.error(image)
  if (image.isConnected) fireEvent.error(image)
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
  const img = screen.getByAltText(/Пример выполнения/)
  const first = screen.getByRole('button', { name: /Исходное положение/ })
  const second = screen.getByRole('button', { name: /Конечное положение/ })
  const start = img.getAttribute('src')
  fireEvent.click(second)
  expect(second.getAttribute('aria-pressed')).toBe('true')
  expect(img.getAttribute('src')).not.toBe(start)
  expect(screen.getByText('8–10')).toBeTruthy()
  fireEvent.click(first)
  expect(first.getAttribute('aria-pressed')).toBe('true')
  expect(img.getAttribute('src')).toBe(start)
})
