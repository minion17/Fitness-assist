import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Faq from './Faq'
import * as tg from './telegram'

afterEach(() => {cleanup();vi.restoreAllMocks()})

test('FAQ page: topics filter the questions, search narrows them, a tap shows the answer', async () => {
  vi.spyOn(tg, 'api').mockResolvedValue({
    topics: [{ id: 'a', title: 'Набор' }, { id: 'b', title: 'Сон' }],
    items: [{ id: 1, topic: 'a', q: 'Сколько белка?', a: 'Около 2 г на кг.', src: 'Sports Medicine, 2022', mine: 'Твоя норма 157 г.' }, { id: 2, topic: 'b', q: 'Сколько спать?', a: '7–9 часов.' }],
  })
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const back = vi.fn()
  render(<Faq onBack={back} />)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Частые вопросы?' })).toBeTruthy()
  expect(document.querySelector('.faq-hero [data-emotion=thinking] img')).toBeTruthy()
  await screen.findByText('Выбери тему')
  expect(screen.queryByText('Сколько спать?')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Сон' }))
  expect(screen.queryByText('Сколько белка?')).toBeNull()
  expect(screen.getByText('Сколько спать?')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Поиск по вопросам'), { target: { value: 'белк' } })
  fireEvent.click(screen.getByRole('button', { name: 'Искать во всех темах' }))
  expect(screen.getByText('Сколько белка?')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Все темы' }))
  fireEvent.click(screen.getByRole('button', { name: 'Все вопросы' }))
  expect(screen.getByText('Сколько спать?')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Поиск по вопросам'), { target: { value: 'белк' } })
  expect(screen.queryByText('Сколько спать?')).toBeNull()
  fireEvent.click(screen.getByText('Сколько белка?'))
  await waitFor(() => expect(screen.getByText('Около 2 г на кг.')).toBeTruthy())
  expect(screen.getByText('Источник: Sports Medicine, 2022')).toBeTruthy()
  expect(screen.getByText('Твоя норма 157 г.')).toBeTruthy()
  const question = screen.getByRole('button', { name: 'Сколько белка?' })
  expect(question.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(question)
  expect(question.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(screen.getByRole('button', { name: /Назад/ }))
  expect(back).toHaveBeenCalledOnce()
})

test('habit change entry opens the specific educational topic and a verified source link', async()=>{
  vi.spyOn(tg,'api').mockResolvedValue({topics:[{id:'change_habits',title:'Хочу изменить привычки'},{id:'energy',title:'Сон'}],items:[{id:501,topic:'change_habits',q:'Хочу бросить курить. С чего начать?',a:'Это общая информация.',src:'ВОЗ, 2024',src_url:'https://www.who.int/publications/i/item/9789240096431'},{id:1,topic:'energy',q:'Сколько спать?',a:'7–9 часов.'}]})
  render(<Faq onBack={()=>{}} initialTopic="change_habits"/>)
  await screen.findByText('Хочу бросить курить. С чего начать?')
  expect(screen.queryByText('Сколько спать?')).toBeNull()
  fireEvent.click(screen.getByText('Хочу бросить курить. С чего начать?'))
  expect(screen.getByRole('link',{name:'ВОЗ, 2024'}).getAttribute('href')).toBe('https://www.who.int/publications/i/item/9789240096431')
})


test('deep link opens exactly the requested FAQ answer and leaves other answers collapsed',async()=>{
 vi.spyOn(tg,'api').mockResolvedValue({topics:[{id:'gym',title:'Тренировки'}],items:[{id:220,topic:'gym',q:'Нужно ли тренироваться до отказа?',a:'Нет.'},{id:510,topic:'gym',q:'Как заниматься и прогрессировать?',a:'Начни с разминки.'}]})
 const back=vi.fn()
 render(<Faq onBack={back} initialTopic="gym" initialQuestionId={510}/>)
 expect(await screen.findByText('Начни с разминки.')).toBeTruthy()
 expect(screen.getByRole('button',{name:'Как заниматься и прогрессировать?'})).toHaveProperty('ariaExpanded','true')
 expect(screen.getByRole('button',{name:'Нужно ли тренироваться до отказа?'})).toHaveProperty('ariaExpanded','false')
 fireEvent.click(screen.getByRole('button',{name:/Назад/}))
 expect(back).toHaveBeenCalledOnce()
})
