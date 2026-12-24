import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Checkin from './Checkin'

const { api, postJson } = vi.hoisted(() => ({
  api: vi.fn(), postJson: vi.fn((body: unknown) => body),
}))
vi.mock('./telegram', () => ({ api, postJson, tgUser: undefined }))
vi.mock('./haptics', () => ({ haptic: vi.fn() }))
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks() })

it('shows poster-styled duration choices and preserves the selected sleep values', async () => {
  vi.spyOn(Date.prototype, 'getHours').mockReturnValue(9)
  api.mockResolvedValueOnce({ sleep: null, quality: null, energy: null, insight: null })
    .mockResolvedValueOnce({ sleep: 3, quality: null, energy: null, insight: null })
    .mockResolvedValueOnce({ sleep: 3, quality: 2, energy: null, insight: null })
  render(<Checkin />)
  const sleep = await screen.findByRole('button', { name: '7–8 ч' })
  expect(sleep.querySelector('.checkin-duration-number')?.textContent).toBe('7–8')
  expect(sleep.querySelector('.checkin-duration-unit')?.textContent).toBe('ч')
  expect(screen.getAllByRole('button')).toHaveLength(4)
  fireEvent.click(sleep)
  const normal = await screen.findByRole('button', { name: 'Нормальный' })
  expect(postJson).toHaveBeenCalledWith({ sleep: 3 })
  expect(screen.queryByText('Так себе')).toBeNull()
  fireEvent.click(normal)
  expect(await screen.findByRole('button', { name: 'Нормально' })).toBeTruthy()
  expect(postJson).toHaveBeenCalledWith({ quality: 2 })
})
