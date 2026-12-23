import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import Empty from './Empty'
import { Offline } from './NexNote'

test('an empty list shows Nex with its text, a failed load shows a sad Nex and the reason', () => {
  const { container } = render(<><Empty title="Пока пусто" text="Здесь появится" /><Offline text="Нет связи. Вернётся" /></>)
  expect(container.querySelectorAll('img.nex-spot')).toHaveLength(2)
  expect(screen.getByText('Пока пусто')).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toBe('Нет связи. Вернётся')
  expect((container.querySelectorAll('img.nex-spot')[1] as HTMLImageElement).src).toContain('/white/sad-still.webp')
})
