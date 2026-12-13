import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { StreakSheet, type StreakInfo } from './StreakSheet'
afterEach(cleanup)

const base: StreakInfo = {
  streak: 4, best: 9, started: '2026-12-10', today_done: false, freezes: 1, max_freezes: 2, next_milestone: 7, to_next_week: 3, week_xp: 20,
  active_30: 14, weak_weekday: 6,
  days: Array.from({ length: 35 }, (_, i) => ({ date: new Date(Date.UTC(2026, 10, 10 + i)).toISOString().slice(0, 10), state: i < 5 ? 'none' : i === 34 ? 'today' : 'on' })),
}
const mocked = vi.hoisted(() => ({ result: null as unknown }))
vi.mock('./telegram', () => ({ api: vi.fn(async () => mocked.result) }))

it('показывает рекорд, что сохранит серию сегодня, ближайшую цель и слабый день', async () => {
  mocked.result = base
  render(<StreakSheet onClose={vi.fn()} />)
  await waitFor(() => expect(screen.getByText(/рекорд/)).toBeTruthy())
  expect(screen.getByText('9 дней')).toBeTruthy()
  expect(screen.getByText(/Сегодня ещё можно/)).toBeTruthy()
  expect(screen.getByText(/до следующей недели серии 3 дня/i)).toBeTruthy()
  expect(screen.getByText(/ещё 3 дня/)).toBeTruthy()
  expect(screen.getByText(/пустует в воскресенье/)).toBeTruthy()
})

it('сегодня уже засчитан: без тревожной подсказки; без слабого дня подсказки тоже нет', async () => {
  mocked.result = { ...base, today_done: true, weak_weekday: null }
  render(<StreakSheet onClose={vi.fn()} />)
  await waitFor(() => expect(screen.getByText('Сегодня уже засчитан.')).toBeTruthy())
  expect(screen.queryByText(/пустует/)).toBeNull()
})
