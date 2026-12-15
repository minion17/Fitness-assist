import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { DayPlan } from './DayPlan'

test('the day plan lists each part with its own text and hint; a part outside the ring has no bar', () => {
  const { container } = render(<DayPlan total={40} onClose={() => {}} parts={[
    { label: 'Питание', pct: 60, text: '1 200 из 2 000 ккал', hint: 'Ещё 600 ккал' },
    { label: 'Тренировка', pct: null, text: 'день отдыха', hint: 'Процент не снижает' },
  ]} />)
  expect(screen.getByText('Сегодня выполнено 40%. Процент это среднее по частям ниже.')).toBeTruthy()
  expect(screen.getByText('Ещё 600 ккал')).toBeTruthy()
  expect(container.querySelectorAll('.plan-row')).toHaveLength(2)
  expect(container.querySelectorAll('.plan-row .bar')).toHaveLength(1)
})
