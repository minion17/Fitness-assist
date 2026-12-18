import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CoachClients } from './Coach'
afterEach(cleanup)

const client = {
  id: 7, link_id: 1, name: 'Аня', days_logged: 5, kcal: 1800, kcal_pct: 96, protein: 110, protein_per_kg: 1.6, workouts: 2, weight: 62.4, weight_change: -0.8,
  last_workout: null, flags: ['плохой сон'], sleep_nights: 5, sleep_hours: 6.1, sleep_quality: 1.4, energy: 2,
  goal: 'muscle_gain', trend: [100, 90, 0, 120, 95, 60, 100], last_seen_days: 1,
}
const detail = {
  ...client, targets: { calories: 1900, protein: 110, fat: 60, carbs: 220 }, insight: null, workouts: [],
  days: Array.from({ length: 14 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, kcal: 1800, protein: 100, fat: 60, carbs: 200, water_ml: 0, workouts: 0,
    sleep: i === 13 ? 1 : null, quality: i === 13 ? 1 : null, energy_day: i === 13 ? 1 : null })),
}
vi.mock('./telegram', () => ({
  api: vi.fn(async (url: string) => (url === '/api/coach/clients' ? [client] : detail)), postJson: vi.fn(), tg: undefined,
}))

it('карточка клиента показывает питание, белок, тренировки и сон с качеством; детали — сон по ночам', async () => {
  render(<CoachClients />)
  await waitFor(() => expect(screen.getByText('Аня')).toBeTruthy())
  expect(screen.getByText('6,1 ч')).toBeTruthy()
  expect(screen.getByText('качество: плохо')).toBeTruthy()
  expect(screen.getByText('96 %')).toBeTruthy()
  expect(screen.getByText('набор мышц · активность вчера')).toBeTruthy()  // goal and last activity
  expect(screen.getByText(/Спроси про режим/)).toBeTruthy()  // a line for the coach under the first flag
  expect(document.querySelectorAll('.coach-trend i')).toHaveLength(7)
  fireEvent.click(screen.getByText('Аня'))
  await waitFor(() => expect(screen.getByText('Обратить внимание')).toBeTruthy())
  expect(screen.getByText('<6 ч 😣')).toBeTruthy()
})
