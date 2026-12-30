import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App'

// App mounts lazy modules and may take longer in a shared CI environment.
configure({asyncUtilTimeout: 10000})
beforeEach(()=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(2026,11,23,13,0))})
afterEach(()=>{cleanup();vi.useRealTimers()})

test('bottom navigation opens all five sections', async () => {
  window.scrollTo = () => {}
  render(<App />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Начни ударную серию' })).toBeTruthy()

  const navigation = screen.getByRole('navigation', { name: 'Основная навигация' })
  const tabs = within(navigation).getAllByRole('button')
  expect(tabs).toHaveLength(5)
  expect(tabs.every(button => button.textContent === '' && button.querySelector('svg'))).toBe(true)
  expect(tabs.map(button => button.getAttribute('aria-label'))).toEqual(['Главная', 'Питание', 'Тренировки', 'Прогресс', 'Профиль'])
  const nav = (label: string) => fireEvent.click(screen.getByRole('button', { name: label }))

  nav('Питание')
  expect(screen.getByRole('heading', { name: 'КБЖУ за сегодня' })).toBeTruthy()
  expect(screen.queryByText('Куриная грудка')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:/^Обед.*ккал/}))
  expect(screen.getByText('Куриная грудка')).toBeTruthy() // demo diary outside Telegram; opens on request
  expect(screen.getByText(/Демо-режим: чтобы вести дневник/)).toBeTruthy()

  nav('Тренировки')
  // API is unreachable in tests -> demo program list
  expect((await screen.findByRole('button', { name: 'Программы' })).textContent).toContain('Программа не выбрана')
  fireEvent.click(screen.getByRole('button', { name: 'Программы' }))
  fireEvent.click(screen.getByRole('button', { name: 'Для новичков' }))
  fireEvent.click(screen.getAllByRole('button', { name: 'Посмотреть тренировки' })[0])
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать программу' }))
  expect(screen.getByText('Следующая тренировка')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Меню тренера' }))
  expect(screen.getByRole('heading',{name:'Твой тренер'})).toBeTruthy()
  expect(screen.queryByText('Следующая тренировка')).toBeNull()
  expect(screen.getByRole('button', { name: 'История тренировок' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Другие программы' }))
  expect(screen.getByText('Готовые программы')).toBeTruthy()

  nav('Прогресс')
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Прогресс')
  fireEvent.click(screen.getByRole('group', { name: 'Что смотреть' }).querySelector('button')!)
  fireEvent.click(screen.getByRole('button', { name: 'Тело' })) // the screen is split into parts
  expect(screen.getByText('Параметры тела')).toBeTruthy() // measurements live next to the weight chart

  nav('Профиль')
  expect(screen.getByText('Демо-режим')).toBeTruthy()
  expect(screen.getByText('Уровень 1')).toBeTruthy()
  expect(screen.getByText('0 / 100 XP до уровня 2')).toBeTruthy()

  nav('Главная')
  expect(screen.getByRole('button', { name: 'Питание: подробнее' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Главная' }).getAttribute('aria-current')).toBe('page')
})

test('short questionnaire offers ready programs without forcing a personal plan', async () => {
  window.scrollTo = () => {}
  localStorage.removeItem('setly-q-short-v2')
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Профиль' }))
  fireEvent.click(screen.getByRole('button', { name: 'Заполнить анкету' }))
  const click = (name:string|RegExp) => fireEvent.click(screen.getByRole('button',{name}))
  click('Продолжить');expect(screen.getByRole('alert').textContent).toBe('Выбери пол')
  click('Женский');fireEvent.change(screen.getByLabelText('Год рождения'),{target:{value:'1995'}})
  fireEvent.change(screen.getByLabelText('Рост'),{target:{value:'400'}});fireEvent.change(screen.getByLabelText('Вес'),{target:{value:'61,5'}})
  click('Продолжить');expect(screen.getByRole('alert').textContent).toBe('Рост: от 120 до 230')
  fireEvent.change(screen.getByLabelText('Рост'),{target:{value:'168'}});click('Продолжить')
  click('Снизить вес');fireEvent.change(screen.getByLabelText('Желаемый вес'),{target:{value:'58'}});click('Продолжить');click(/Умеренная/);click('Продолжить')
  expect(screen.queryByLabelText('Силовой приоритет')).toBeNull()
  click('Пропустить');click('Пропустить');click('Сохранить и начать')
  expect(await screen.findByRole('heading',{name:'Твои первые ориентиры'})).toBeTruthy()
  expect(screen.queryByRole('button',{name:'Собрать персональную программу'})).toBeNull()
  expect(screen.getByRole('button',{name:'Сохранить постер'})).toBeTruthy()
  expect(screen.getByRole('button',{name:'Поделиться постером'})).toBeTruthy()
  click('Посмотреть готовые программы')
  expect(await screen.findByRole('heading',{name:'Готовые программы'})).toBeTruthy()
  expect(screen.queryByRole('heading',{name:'Основная цель'})).toBeNull()
  click('Профиль');expect(screen.queryByText('Снижение веса')).toBeNull() // the numbers live in «Прогресс» → «Тело»
  expect(screen.getByText(/168 см, 61,5 кг/)).toBeTruthy();click('Мои данные')
  expect(await screen.findByText('Снижение веса')).toBeTruthy()
  expect(screen.getByRole('button',{name:'Прогресс'}).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('button',{name:'Изменить анкету'})).toBeTruthy()
  expect(screen.getByText('168')).toBeTruthy();expect(screen.getByText('61,5')).toBeTruthy()
})

test('home water tracker, food shortcut and theme picker work in demo mode', async () => {
  window.scrollTo = () => {}
  render(<App />)
  // demo: no account -> no edit buttons, ring still shows the goal
  await waitFor(() => expect(screen.getByRole('button', { name: 'Питание: подробнее' }).textContent).toMatch(/\/ 2\s000 ккал/))
  expect(screen.getByRole('button', { name: 'Вода: подробнее' }).textContent).toContain('0 / 2 л') // nothing drunk yet

  fireEvent.click(screen.getByRole('button', { name: 'Профиль' }))
  fireEvent.click(screen.getByRole('button', { name: /Настройки/ })) // the look lives in Профиль → Настройки
  fireEvent.click(screen.getByRole('button', { name: 'Салатовая' }))
  expect(document.documentElement.dataset.theme).toBe('green')
  expect(screen.queryByRole('group', { name: 'Акцентный цвет' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Светлая' }))
  expect(document.documentElement.dataset.theme).toBe('light')
  fireEvent.click(screen.getByRole('button', { name: 'Акцент #a98bff' }))
  expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#7746db')  // solid, high-contrast accent in the light theme
  expect(document.documentElement.style.getPropertyValue('--accent-text')).toBe('#7746db')
  fireEvent.click(screen.getByRole('button', { name: 'Как в Telegram' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#a98bff')
  expect(document.documentElement.style.getPropertyValue('--accent-text')).toBe('')
})


test('guests can view all 18 lightweight awards with PNG fallback and open original details', async () => {
  window.scrollTo = () => {}
  sessionStorage.setItem('setly-progress-part', 'awards') // old selection must no longer open awards
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Прогресс' }))
  const reports = within(screen.getByRole('group', {name:'Что смотреть'}))
  fireEvent.click(reports.getByRole('button', { name: 'Питание' }))
  expect(reports.queryByRole('button', { name: 'Награды' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Профиль' }))
  fireEvent.click(screen.getByRole('button', { name: 'Все награды' }))
  expect(await screen.findByRole('heading', { name: 'Награды' })).toBeTruthy()
  expect(screen.queryByRole('group', {name:'Что смотреть'})).toBeNull()
  const awards = await screen.findAllByRole('button', { name: /^Открыть достижение:/ })
  expect(awards).toHaveLength(18)
  const thumbnails = awards.map(button => button.querySelector('source[type="image/png"]')?.getAttribute('srcset'))
  expect(new Set(thumbnails).size).toBe(18)
  expect(thumbnails.every(path => path?.startsWith('/images/achievements/thumb/') && path.endsWith('.png?v=poses2'))).toBe(true)
  const originals = awards.map(button => button.querySelector('img')?.getAttribute('src'))
  expect(new Set(originals).size).toBe(18)
  expect(originals.every(path => path?.startsWith('/images/achievements/individual/') && path.endsWith('.png?v=poses2'))).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Открыть достижение: Железная воля' }))
  const dialog = screen.getByRole('dialog')
  expect(dialog.querySelector('source[type="image/webp"]')).toBeNull()
  expect(dialog.querySelector('img')?.getAttribute('src')).toBe('/images/achievements/individual/iron_will_1.png?v=poses2')
  expect(screen.queryByText('+25 XP')).toBeNull()
  sessionStorage.removeItem('setly-progress-part')
})

test('settings opens the PRO overview and returns without changing access', async () => {
  window.scrollTo = () => {}
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Профиль' }))
  fireEvent.click(screen.getByRole('button', { name: /Настройки/ }))
  fireEvent.click(screen.getByRole('button', { name: 'NEXTLY PRO' }))
  expect(screen.getByRole('heading', { name: 'NEXTLY PRO' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Персональная программа' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Персональный рацион' })).toBeTruthy()
  expect(screen.getByText('В планах')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Оформление пока недоступно' }).hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Назад в настройки' }))
  expect(screen.getByRole('heading', { name: 'Настройки' })).toBeTruthy()
})
