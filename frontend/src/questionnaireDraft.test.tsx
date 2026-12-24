import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import Questionnaire from './Questionnaire'

const identity=vi.hoisted(()=>({id:712345612}))
vi.mock('./telegram',async importOriginal=>({...await importOriginal<typeof import('./telegram')>(),tgUser:identity}))

test('a closed questionnaire reopens on the same screen with the answers', async () => {
  localStorage.clear()
  identity.id=712345612
  const onSave = vi.fn(async () => {})
  const open = () => render(<Questionnaire initial={null} onSave={onSave} />)
  open()
  fireEvent.click(screen.getByRole('button', { name: /Женский/ }))
  fireEvent.change(screen.getByLabelText('Год рождения'), {target:{value:'1995'}})
  fireEvent.change(screen.getByLabelText('Рост'), {target:{value:'168'}})
  fireEvent.change(screen.getByLabelText('Вес'), {target:{value:'61,5'}})
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }))
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('2. Основная цель')
  cleanup()
  open()
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('2. Основная цель')
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  expect(screen.getByRole('button', { name: /Женский/ }).getAttribute('aria-pressed')).toBe('true')
  expect((screen.getByLabelText('Вес') as HTMLInputElement).value).toBe('61,5')
  cleanup()
  // An unrelated account or a guest must not resume another person's draft.
  for(const id of [712345613,0]) {
    identity.id=id
    open()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('1. О тебе')
    expect((screen.getByLabelText('Вес') as HTMLInputElement).value).toBe('')
    cleanup()
  }
})
