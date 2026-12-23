import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { exerciseLoad, usesWeight } from './exerciseLoad'
import PastWorkout from './PastWorkout'
import ProgramBuilder, { type ProgramDraft } from './ProgramBuilder'
import { api } from './telegram'
import type { Program } from './types'
vi.mock('./telegram', () => ({ api: vi.fn(async () => ({ xp_awarded: 0 })), postJson: (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) }), tg: undefined }))
vi.mock('./haptics', () => ({ haptic: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

test('catalog metadata, custom bodyweight exercises, weighted variants and unknown gear stay distinct', () => {
  for (const name of ['Подтягивания широким хватом', 'Подъём ног в висе', 'Отжимания от пола']) expect(usesWeight({ name })).toBe(false)
  expect(usesWeight({ name: 'Своё движение', is_bodyweight: true })).toBe(false)
  expect(usesWeight({ name: 'Своё движение' })).toBe(true)
  expect(exerciseLoad({ name: 'Подтягивания с весом' })).toBe('additional')
  expect(exerciseLoad({ name: 'Отжимания в жилете', is_bodyweight: true })).toBe('additional')
  expect(exerciseLoad({ name: 'Жим штанги лежа' })).toBe('external')
})
const program: Program = { id: 1, name: 'Тест', goal: '', level: 'beginner', days_per_week: 1, description: null, days: [{ id: 2, day_name: 'День', day_order: 1, exercises: [{ exercise_id: 3, name: 'Подъём ног в висе', sets: 1, reps: '10', rest_seconds: 60, notes: null, planned_weights: [50] }] }] }

test('logging a past bodyweight workout has repetitions only and sends zero kilograms', async () => {
  render(<PastWorkout program={program} dayId={2} onDone={() => {}} onClose={() => {}} />)
  expect(screen.queryByLabelText('Подъём ног в висе, подход 1: вес')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }))
  await waitFor(() => expect(vi.mocked(api)).toHaveBeenCalled())
  const payload = JSON.parse(vi.mocked(api).mock.calls[0][1]!.body as string)
  expect(payload.sets[0]).toMatchObject({ reps: 10, weight_kg: 0 })
})

test('program editor removes stale planned weights from bodyweight exercises', async () => {
  const save = vi.fn(async (_draft: ProgramDraft) => {})
  render(<ProgramBuilder exercises={[{ id: 3, name: 'Подъём ног в висе', is_bodyweight: true }]} initial={program} onSave={save} onCancel={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить программу' }))
  await waitFor(() => expect(save).toHaveBeenCalledOnce())
  expect(save.mock.calls[0][0].days[0].exercises[0].planned_weights).toBeNull()
})

test('explicitly prescribed added load on strict pullups and dips is not discarded', () => {
  expect(exerciseLoad({name:"Подтягивания прямым хватом", source_id:"Pullups", is_bodyweight:true, planned_weights:[15,15]})).toBe("additional")
  expect(exerciseLoad({name:"Отжимания на брусьях", source_id:"Parallel_Bar_Dip", is_bodyweight:true, planned_weights:[20]})).toBe("additional")
  expect(exerciseLoad({name:"Подтягивания прямым хватом", source_id:"Pullups", is_bodyweight:true, planned_weights:[0]})).toBe("bodyweight")
})
