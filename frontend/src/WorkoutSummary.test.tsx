import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import WorkoutSummary from './WorkoutSummary'
import { createWorkoutCard, downloadWorkoutCard, resultFromHistory, workoutCaption, workoutMetrics, workoutPresentationTitle, type WorkoutResult } from './workoutShare'

vi.mock('./workoutShare', async original => ({ ...await original<typeof import('./workoutShare')>(), createWorkoutCard: vi.fn(), downloadWorkoutCard: vi.fn() }))
const result: WorkoutResult = { title: 'День 1: Всё тело', completedAt: '2026-12-12T10:00:00Z', minutes: 35, sets: 2, plannedSets: 3, tonnage: 0, xp: 50,
  exercises: [{ name: 'Приседания', sets: 2, plannedSets: 3, reps: 24, seconds: 0, maxWeight: 0 }] }
const file = new File(['image'], 'workout.png', { type: 'image/png' })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks() })

const show = () => {
  vi.mocked(createWorkoutCard).mockResolvedValue(file)
  const exit = vi.fn()
  render(<WorkoutSummary result={result} records={[]} effort={<p>Как ощущения?</p>} onExit={exit} />)
  return exit
}

test('shows real completion and repeats instead of zero kilograms; details remain expandable', async () => {
  const exit = show()
  expect(screen.getByText('Выполнено 2 из 3 подходов')).toBeTruthy()
  expect(screen.getByRole('heading',{name:'Итоги тренировки'})).toBeTruthy()
  expect(screen.getByText('12.12.26')).toBeTruthy()
  const progress=screen.getByRole('progressbar',{name:'Выполнено подходов'})
  expect(progress.getAttribute('aria-valuenow')).toBe('2')
  expect(progress.getAttribute('aria-valuemax')).toBe('3')
  expect(screen.getByRole('region',{name:'Итоги тренировки'}).classList.contains('card')).toBe(false)
  expect(screen.getByRole('region',{name:'Итоги тренировки'}).querySelectorAll('.workout-summary-grid > div')).toHaveLength(2)
  expect(within(screen.getByRole('article',{name:'Постер тренировки'})).getByText('24')).toBeTruthy()
  expect(screen.queryByText('кг объёма')).toBeNull()
  expect(screen.getByRole('button', { name: 'Некс: помахать' })).toBeTruthy()
  const details = screen.getByText('Что получилось').closest('details')!
  expect(details.open).toBe(false)
  fireEvent.click(screen.getByText('Что получилось'))
  expect(details.open).toBe(true)
  expect(details.querySelector('.workout-exercise-index')?.textContent).toBe('01')
  expect(details.querySelectorAll('.workout-exercise-stats > span')).toHaveLength(2)
  expect(details.querySelector('.workout-exercise-stats')?.textContent).toContain('2 / 3')
  await screen.findByRole('button', { name: 'Поделиться результатом' })
  fireEvent.click(screen.getByRole('button', { name: 'Готово' }))
  expect(exit).toHaveBeenCalledOnce()
})

test('downloads a PNG when native file sharing is unavailable', async () => {
  vi.stubGlobal('navigator', { canShare: () => false })
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Поделиться результатом' }))
  expect(downloadWorkoutCard).toHaveBeenCalledWith(file)
  expect(screen.getByRole('status').textContent).toContain('Карточка скачана')
})

test('native share cancellation is silent and does not trigger an unwanted download', async () => {
  const share = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'))
  vi.stubGlobal('navigator', { canShare: () => true, share })
  show()
  fireEvent.click(await screen.findByRole('button', { name: 'Поделиться результатом' }))
  await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ files: [file], title: result.title })))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Поделиться результатом' }).hasAttribute('disabled')).toBe(false))
  expect(downloadWorkoutCard).not.toHaveBeenCalled()
  expect(screen.queryByRole('status')).toBeNull()
})

test('historical results separate timed work from volume and never invent the original plan or XP', () => {
  const history = resultFromHistory({ title: 'Кор', started_at: '2026-12-12T09:30:00Z', completed_at: '2026-12-12T10:00:00Z' }, [
    { name: 'Жим', reps: 10, duration_seconds: null, weight_kg: 50 },
    { name: 'Жим', reps: 8, duration_seconds: null, weight_kg: 55 },
    { name: 'Планка', reps: null, duration_seconds: 60, weight_kg: 10 },
  ])
  expect(history.tonnage).toBe(940)
  expect(history.minutes).toBe(30)
  expect(history.exercises).toHaveLength(2)
  expect(history.plannedSets).toBeNull()
  expect(workoutCaption(history)).not.toContain('из null')
  expect(workoutCaption(history)).not.toContain('XP')
  expect(workoutCaption(history)).toContain('NEXTLY')
  expect(workoutMetrics({ ...result, exercises: [{ ...result.exercises[0], reps: 0, seconds: 60 }] })[2]).toEqual({ value: '60', label: 'сек работы' })
})

test('a historical result does not replay the one-shot completion reveal', () => {
  const view=render(<WorkoutSummary result={result} records={[]} onExit={()=>{}} />)
  expect(view.container.querySelector('.workout-poster-enter')).toBeNull()
})

test('historical poster does not invent a completion rail',()=>{
  const past={...result,plannedSets:null}
  const view=render(<WorkoutSummary result={past} records={[]} onExit={()=>{}}/>)
  expect(screen.queryByRole('progressbar',{name:'Выполнено подходов'})).toBeNull()
  expect(view.container.querySelector('.workout-result-progress')).toBeTruthy()
})

test('poster presents a compact readable Russian workout name without deleting the original title',()=>{
  const title='День 3: Legs (Ноги, Пресс) · Тяни-Толкай-Ноги (PPL)'
  expect(workoutPresentationTitle(title)).toEqual({day:'День 3',name:'Ноги, пресс'})
  expect(workoutPresentationTitle('День 1: Всё тело')).toEqual({day:'День 1',name:'Всё тело'})
  expect(workoutPresentationTitle('Моя тренировка · Спина')).toEqual({day:null,name:'Моя тренировка · Спина'})
  render(<WorkoutSummary result={{...result,title}} records={[]} onExit={()=>{}}/>)
  expect(screen.getByText('Ноги, пресс')).toBeTruthy()
  expect(screen.getByText('День 3')).toBeTruthy()
  expect(workoutCaption({...result,title})).toContain(title)
})
