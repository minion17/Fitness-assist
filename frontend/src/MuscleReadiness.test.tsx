import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import MuscleReadiness from './MuscleReadiness'
import { api } from './telegram'

vi.mock('./telegram',()=>({api:vi.fn()}))
beforeEach(()=>vi.mocked(api).mockReset())
afterEach(cleanup)

test('labels remaining model time as a range and distinguishes muscles of the next workout',async()=>{
  vi.mocked(api).mockResolvedValue({muscles:{chest:{ready:0.31,hours_left:33,sets:9},calves:{ready:0.90,hours_left:5,sets:3}}})
  render(<MuscleReadiness upcoming={['chest']} onBack={vi.fn()}/>)
  const page=screen.getByRole('region',{name:'Готовность мышц'})
  expect(await within(page).findByText('≈ 24–36 ч')).toBeTruthy()
  expect(within(page).getByText('до 12 ч')).toBeTruthy()
  expect(within(page).getByText(/В следующей тренировке: грудь/)).toBeTruthy()
  expect(within(page).getByText(/Расчётный ориентир, не измерение/)).toBeTruthy()
  expect(page.textContent).not.toContain('31%')
})

test('empty data never certifies that muscles are recovered',async()=>{
  vi.mocked(api).mockResolvedValue({muscles:{}})
  render(<MuscleReadiness onBack={vi.fn()}/>)
  expect(await screen.findByText('Нет недавних нагрузок в расчёте')).toBeTruthy()
  expect(screen.queryByText(/можно нагружать любые/)).toBeNull()
})

test('connection failure is not a recovery green-light and can be retried',async()=>{
  vi.mocked(api).mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({muscles:{}})
  render(<MuscleReadiness onBack={vi.fn()}/>)
  expect(await screen.findByRole('alert')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Повторить'}))
  expect(await screen.findByText('Нет недавних нагрузок в расчёте')).toBeTruthy()
  expect(api).toHaveBeenCalledTimes(2)
})
