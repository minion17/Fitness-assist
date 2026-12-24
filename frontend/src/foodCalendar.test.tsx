import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Calendar from './Calendar'

const { api } = vi.hoisted(() => ({ api: vi.fn() }))
vi.mock('./telegram', () => ({ api, tg: undefined }))
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks() })

it('distinguishes a recorded zero-calorie item from a missing day', async () => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 24, 12))
  api.mockResolvedValue({days:{'2026-12-24':0},goal:2200})
  render(<Calendar value="2026-12-24" onPick={vi.fn()} onClose={vi.fn()}/>)
  const recorded=await screen.findByRole('button',{name:'24 декабря, 0 ккал'})
  expect(recorded.classList.contains('under')).toBe(true)
  expect(screen.getByRole('button',{name:'23 декабря'}).classList.contains('under')).toBe(false)
})
