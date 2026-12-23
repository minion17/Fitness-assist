import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import App from './App'

// App mounts lazy modules and may take longer in a shared CI environment.
configure({asyncUtilTimeout: 10000})
afterEach(cleanup)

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
  expect(screen.getByText('Куриная грудка')).toBeTruthy() // demo diary outside Telegram
  expect(screen.getByText(/Демо-режим: чтобы вести дневник/)).toBeTruthy()

  nav('Тренировки')
  // API is unreachable in tests -> demo program list
  expect((await screen.findByRole('button', { name: 'Программы' })).textContent).toContain('Программа не выбрана')
  fireEvent.click(screen.getByRole('button', { name: 'Программы' }))
  fireEvent.click(screen.getAllByRole('button', { name: 'Посмотреть тренировки' })[0])
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать программу' }))
  fireEvent.click(screen.getByRole('button', { name: 'Меню тренера' }))
  expect(screen.getByRole('button', { name: 'Программы' })).toBeTruthy()
  expect(screen.getByText('Следующая тренировка')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'История тренировок' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Программы' }))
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

test('questionnaire: selection waits for Continue and all answers are saved', async () => {
  window.scrollTo = () => {}
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Профиль' }))
  fireEvent.click(screen.getByRole('button', { name: 'Заполнить анкету' }))
  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
  const title = () => screen.getByRole('heading', { level: 1 }).textContent
  const alert = () => screen.getByRole('alert').textContent
  const chooseAndContinue = (name: string | RegExp, nextTitle: string) => {
    const currentTitle = title()
    click(name)
    expect(title()).toBe(currentTitle)
    click('Продолжить')
    expect(title()).toBe(nextTitle)
  }

  const slide = (name: string, value: number) => fireEvent.change(screen.getByRole('slider', { name }), { target: { value: String(value) } })
  click('Продолжить')
  expect(alert()).toBe('Выбери пол')
  chooseAndContinue(/Женский/, 'Немного о тебе')
  const [year, height, weight] = screen.getAllByRole('textbox')
  fireEvent.change(year, { target: { value: '1995' } })
  fireEvent.change(height, { target: { value: '400' } })
  fireEvent.change(weight, { target: { value: '61,5' } })
  click('Продолжить')
  expect(alert()).toBe('Рост: от 120 до 230')
  fireEvent.change(height, { target: { value: '168' } })
  click('Продолжить')
  chooseAndContinue(/Снизить вес/, 'Каково твоё телосложение?')
  expect(screen.getByRole('img', { name: /Телосложение/ })).toBeTruthy() // our drawing
  click('Продолжить')
  expect(alert()).toBe('Сдвинь ползунок')
  fireEvent.change(screen.getByRole('slider', { name: 'Телосложение сейчас' }), { target: { value: '5' } })
  click('Продолжить')
  slide('Целевое телосложение', 3)
  click('Продолжить')
  expect(title()).toBe('Желаемый вес')
  expect((screen.getByRole('slider', { name: 'Желаемый вес' }) as HTMLInputElement).value).toBe('55') // −10% for weight loss
  expect(screen.getByText(/Минус 6,5 кг/)).toBeTruthy()
  // an optional date: 4 weeks is too soon for 6,5 kg at a safe pace
  fireEvent.change(screen.getByLabelText('Дата цели'), { target: { value: new Date(Date.now() + 30 * 864e5).toLocaleDateString('sv-SE') } })
  click('Продолжить')
  expect(title()).toBe('Твой ориентир')
  expect(screen.getByText(/безопасно получится минус 2,5 кг/)).toBeTruthy()
  expect(screen.getByText('Снизить вес на 6,5 кг')).toBeTruthy()
  expect(screen.getByText('61,5 кг')).toBeTruthy()
  expect(screen.getByText('55 кг')).toBeTruthy()
  click('Назад')
  slide('Желаемый вес', 62)
  click('Продолжить')
  expect(screen.getByText('Набрать вес на 0,5 кг')).toBeTruthy()
  expect(screen.getByText(/Цель — снизить вес, а желаемый вес больше/)).toBeTruthy()
  click('Назад')
  slide('Желаемый вес', 55)
  click('Продолжить')
  click('Продолжить')
  const chooseFirst = (name: string) => fireEvent.keyDown(screen.getByRole('slider', { name }), { key: 'Home' })
  chooseFirst('Уровень подготовки')
  click('Продолжить')
  chooseAndContinue(/Умеренная/, 'Где будешь тренироваться?')
  chooseAndContinue(/Дома/, 'Что есть под рукой?')
  expect(screen.getByRole('button', { name: 'Собственный вес' }).getAttribute('aria-pressed')).toBe('true') // home preset
  click('Гантели')
  click('Продолжить')
  expect(title()).toBe('Когда будешь тренироваться?')
  expect(screen.getByText('20 мин')).toBeTruthy()
  click('Продолжить')
  expect(alert()).toBe('Отметь хотя бы один день')
  for (const day of ['Пн', 'Ср', 'Пт']) click(day)
  expect(screen.getByText('Дни недели · 3')).toBeTruthy()
  slide('Длительность тренировки', 2)
  click('Продолжить')
  expect(screen.getByRole('button', { name: 'Пропустить' })).toBeTruthy() // focus is optional
  click('Живот')
  click('Продолжить')
  // back keeps the answers
  click('Назад')
  expect(screen.getByRole('button', { name: 'Живот', pressed: true })).toBeTruthy()
  click('Продолжить')
  // sleep and stress are optional now
  expect(title()).toBe('Сон и стресс')
  expect(screen.getByRole('button', { name: 'Пропустить' })).toBeTruthy()
  slide('Сон, часов', 7.5)
  slide('Уровень стресса', 2)
  click('Продолжить')
  // demo mode counts as consented: the health screen
  expect(title()).toBe('Здоровье')
  click('Орехи')
  click('Да')
  click('Продолжить')
  expect(alert()).toBe('Выбери зону ограничения')
  click('Колени')
  click('Продолжить')

  expect(title()).toBe('Есть отдельная цель в тренировках?')
  expect(screen.getByRole('button', { name: 'Пропустить' })).toBeTruthy()
  expect(screen.queryByLabelText('Подтягивания: текущие повторы')).toBeNull()
  fireEvent.change(screen.getByLabelText('Силовой приоритет'), { target: {value:'first_pullup'} })
  fireEvent.change(screen.getByLabelText('Подтягивания: текущие повторы'), { target: {value:'0'} })
  click('Продолжить')
  click('Назад')
  expect((screen.getByLabelText('Подтягивания: текущие повторы') as HTMLInputElement).value).toBe('0')
  click('Продолжить')
  expect(title()).toBe('Твой план готов')
  expect(screen.getByText('11–21 нед.')).toBeTruthy() // 6.5 kg at 0.5–1 % of 61.5 kg a week
  click('Сохранить и начать')
  expect(await screen.findByText('Твои первые ориентиры')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Вернуться в профиль' }))
  expect(await screen.findByText('Снижение веса')).toBeTruthy()
  expect(screen.getByText('168')).toBeTruthy()
  expect(screen.getByText('61,5')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Изменить анкету' })).toBeTruthy()
  click('Моя цель: Снижение веса')
  expect(await screen.findByRole('heading',{name:'Основная цель'})).toBeTruthy()
  expect(screen.getByRole('region',{name:'Текущие ответы'}).textContent).toContain('Снижение веса')
  expect(screen.getByRole('region',{name:'Текущие ответы'}).textContent).toContain('Собственный вес, Гантели')
  expect(screen.queryByRole('button',{name:'Изменить анкету'})).toBeNull() // demo is read-only for training program changes
  click('Отмена')
  expect(await screen.findByRole('button',{name:'Моя цель: Снижение веса'})).toBeTruthy()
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
  expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#8462f5')  // light theme: deeper shade of the chosen accent
  expect(document.documentElement.style.getPropertyValue('--accent-text')).toBe('#5a37d6')
  fireEvent.click(screen.getByRole('button', { name: 'Как в Telegram' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#a98bff')
  expect(document.documentElement.style.getPropertyValue('--accent-text')).toBe('')
})


test('guests can view all 18 PNG awards inside the app and open their details', async () => {
  window.scrollTo = () => {}
  sessionStorage.setItem('setly-progress-part', 'awards')
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Прогресс' }))
  const awards = await screen.findAllByRole('button', { name: /^Открыть достижение:/ })
  expect(awards).toHaveLength(18)
  const paths = awards.map(button => button.querySelector('img')?.getAttribute('src'))
  expect(new Set(paths).size).toBe(18)
  expect(paths.every(path => path?.startsWith('/images/achievements/individual/') && path.endsWith('.png'))).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Открыть достижение: Железная воля' }))
  const dialog = screen.getByRole('dialog')
  expect(dialog.querySelector('img')?.getAttribute('src')).toBe('/images/achievements/individual/iron_will_1.png')
  expect(screen.queryByText('+25 XP')).toBeNull()
  sessionStorage.removeItem('setly-progress-part')
})
