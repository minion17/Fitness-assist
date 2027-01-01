import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Progress from './Progress'
import Reward, { AchievementUnlocked, LevelPreview } from './Reward'

vi.mock('./haptics', () => ({ haptic: vi.fn() }))
afterEach(() => { cleanup(); sessionStorage.clear() })

test.each([null, '2026-11-20'])('opens an award, replays its artwork and closes without granting XP (%s)', (unlocked_at) => {
  render(<Progress start="awards" canEdit={false} achievements={[{ code: 'norm_7', icon: '🎯', title: 'Точно в цель', hint: 'Семь дней в норме', progress: 0, target: 7, unlocked_at }]} freezes={0} body={null} />)
  fireEvent.click(screen.getByRole('button', { name: 'Открыть достижение: Точно в цель' }))
  const dialog = screen.getByRole('dialog')
  expect(screen.queryByText('+25 XP')).toBeNull()
  if (!unlocked_at) expect(screen.getByText('Пока не получено. Семь дней в норме')).toBeTruthy()
  const first = dialog.querySelector('.achievement-reveal')
  fireEvent.click(screen.getByRole('button', { name: 'Повторить анимацию награды' }))
  expect(dialog.querySelector('.achievement-reveal')).not.toBe(first)
  expect(first?.isConnected).toBe(false)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('button', { name: 'Открыть достижение: Точно в цель' })).toBeTruthy()
})


test('level celebration shows progress and continues through its close callback', () => {
  const onClose = vi.fn()
  render(<Reward level={2} levelXp={45} needed={150} streak={1} onClose={onClose} />)
  expect(screen.getByRole('dialog', { name: 'Новый уровень 2' })).toBeTruthy()
  expect(screen.getByText('45 / 150 XP до уровня 3')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }))
  expect(onClose).toHaveBeenCalledOnce()
})

test('visual level preview closes and replays without changing XP', () => {
  render(<LevelPreview />)
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Повторить повышение уровня' }))
  expect(screen.getByRole('dialog', { name: 'Новый уровень 2' })).toBeTruthy()
})

test('achievement modal replays in a confined decorative layer without replacing the dialog or tap target',()=>{
  const onClose=vi.fn()
  render(<AchievementUnlocked code="first_meal" icon="🍎" title="Первый шаг" more={0} viewing hint="Запиши блюдо" onClose={onClose}/>)
  const dialog=screen.getByRole('dialog',{name:'Достижение: Первый шаг'})
  const button=screen.getByRole('button',{name:'Повторить анимацию награды'})
  const stage=dialog.querySelector('.award-display')
  const effect=button.querySelector('.achievement-burst')
  expect(effect?.getAttribute('aria-hidden')).toBe('true')
  expect(effect?.parentElement?.classList.contains('achievement-reveal')).toBe(true)
  expect(effect?.parentElement?.querySelector('.achievement-art')).toBeTruthy()
  fireEvent.click(button)
  expect(button.querySelector('.achievement-burst')).not.toBe(effect)
  expect(effect?.isConnected).toBe(false)
  expect(screen.getByRole('dialog',{name:'Достижение: Первый шаг'})).toBe(dialog)
  expect(dialog.querySelector('.award-display')).toBe(stage)
  expect(screen.getByRole('button',{name:'Повторить анимацию награды'})).toBe(button)
  expect(onClose).not.toHaveBeenCalled()
})
