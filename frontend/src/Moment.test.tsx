import { act, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { Moment, useMoment } from './Moment'

vi.mock('./haptics', () => ({ haptic: vi.fn() }))

function Probe({ progress, streak, loading = false }: { progress: number; streak: number; loading?: boolean }) {
  const [moment, close] = useMoment(progress, streak, loading, '2026-12-10')
  return moment ? <Moment moment={moment} onClose={close} /> : <p>тихо</p>
}

beforeEach(() => localStorage.clear())

it('день закрывается на 100% — праздник, но не при открытии уже закрытого дня', () => {
  const { rerender } = render(<Probe progress={100} streak={3} />)
  expect(screen.getByText('тихо')).toBeTruthy()
  rerender(<Probe progress={60} streak={3} />)
  act(() => { rerender(<Probe progress={100} streak={3} />) })
  expect(screen.getByText('День закрыт на 100%')).toBeTruthy()
})

it('веха серии отмечается один раз и не всплывает на старой серии при открытии', () => {
  const { rerender } = render(<Probe progress={10} streak={30} />)
  expect(screen.getByText('тихо')).toBeTruthy() // 30 already there on open: nothing
  rerender(<Probe progress={10} streak={31} />)
  expect(screen.getByText('тихо')).toBeTruthy()
  localStorage.clear()
  const again = render(<Probe progress={10} streak={6} />)
  again.rerender(<Probe progress={10} streak={7} />)
  expect(screen.getAllByText('7 дней подряд!').length).toBeGreaterThan(0)
})
