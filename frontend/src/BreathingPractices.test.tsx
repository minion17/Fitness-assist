import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import BreathingPractices from './BreathingPractices'

beforeEach(() => vi.useFakeTimers({toFake:['setInterval','clearInterval','performance']}))
afterEach(() => {cleanup();vi.useRealTimers();vi.restoreAllMocks()})
const advance=(ms:number)=>act(()=>{vi.advanceTimersByTime(ms)})
const choose=(name:RegExp)=>fireEvent.click(screen.getByRole('button',{name}))
const start=()=>fireEvent.click(screen.getByRole('button',{name:'Начать'}))
const timer=()=>screen.getByRole('timer').textContent

it('offers three gentle modes but never starts automatically',()=>{
  render(<BreathingPractices onBack={()=>{}}/>)
  expect(screen.getByRole('heading',{name:'Дыхательные практики'})).toBeTruthy()
  expect(screen.getByRole('button',{name:/Свободный ритм/})).toBeTruthy()
  expect(screen.getByRole('button',{name:/Ровное дыхание/})).toBeTruthy()
  expect(screen.getByRole('button',{name:/Мягкий выдох/})).toBeTruthy()
  expect(timer()).toBe('01:00')
  advance(5000)
  expect(timer()).toBe('01:00')
  expect(screen.queryByText('Вдох')).toBeNull()
})

it('guides equal inhale and exhale without a breath-hold and ends at the selected duration',()=>{
  render(<BreathingPractices onBack={()=>{}}/>)
  choose(/Ровное дыхание/);start()
  expect(timer()).toBe('02:00')
  expect(screen.getByRole('status').textContent).toBe('Вдох')
  advance(4000)
  expect(screen.getByRole('status').textContent).toBe('Выдох')
  advance(4000)
  expect(screen.getByRole('status').textContent).toBe('Вдох')
  advance(112000)
  expect(timer()).toBe('00:00')
  expect(screen.getByRole('status').textContent).toBe('Практика завершена')
  expect(screen.getByRole('button',{name:'Повторить'})).toBeTruthy()
})

it('pauses safely and restarts the breathing cue on intentional resume, without losing remaining time',()=>{
  render(<BreathingPractices onBack={()=>{}}/>)
  choose(/Мягкий выдох/);start();advance(5000)
  expect(screen.getByRole('status').textContent).toBe('Выдох')
  fireEvent.click(screen.getByRole('button',{name:'Пауза'}))
  expect(screen.getByRole('status').textContent).toBe('Дыши естественно')
  const left=timer()
  advance(10000);expect(timer()).toBe(left)
  fireEvent.click(screen.getByRole('button',{name:'Продолжить'}))
  expect(screen.getByRole('status').textContent).toBe('Вдох')
  advance(4000);expect(screen.getByRole('status').textContent).toBe('Выдох')
  fireEvent.click(screen.getByRole('button',{name:'Остановить'}))
  expect(timer()).toBe('02:00')
  expect(screen.getByRole('button',{name:'Начать'})).toBeTruthy()
})

it('pauses on a hidden screen and never restarts in the background',()=>{
  render(<BreathingPractices onBack={()=>{}}/>)
  start();advance(2000)
  const hidden=vi.spyOn(document,'hidden','get').mockReturnValue(true)
  fireEvent(document,new Event('visibilitychange'))
  expect(screen.getByRole('button',{name:'Продолжить'})).toBeTruthy()
  const left=timer();advance(20000);expect(timer()).toBe(left)
  hidden.mockReturnValue(false);fireEvent(document,new Event('visibilitychange'))
  advance(2000);expect(timer()).toBe(left)
})

it('offers natural breathing without count cues and closes cleanly with back or escape',()=>{
  const back=vi.fn()
  const view=render(<BreathingPractices onBack={back}/>)
  start();expect(screen.getByRole('status').textContent).toBe('Дыши естественно')
  advance(1000)
  fireEvent.keyDown(window,{key:'Escape'})
  expect(back).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
  view.unmount();expect(vi.getTimerCount()).toBe(0)
})

it('explains safety and limitations, including Wim Hof, with source links',()=>{
  render(<BreathingPractices onBack={()=>{}}/>)
  expect(screen.getByRole('note').textContent).toMatch(/головокружени/)
  expect(screen.getByRole('note').textContent).toMatch(/не в воде/i)
  expect(screen.getByText(/Метод Вима Хофа/)).toBeTruthy()
  expect(screen.getByRole('link',{name:/NHS/}).getAttribute('href')).toMatch(/^https:\/\/www\.nhs\.uk/)
  expect(screen.getByRole('link',{name:/Исследование 2023/}).getAttribute('href')).toMatch(/^https:\/\/pubmed/)
  expect(screen.getByRole('link',{name:/Обзор метода Вима Хофа/}).getAttribute('href')).toMatch(/^https:\/\/journals\.plos\.org/)
})

it('uses the exact monotonic clock for orb and NEX amplitude, freezes on pause and resumes continuously',()=>{
 const {container}=render(<BreathingPractices onBack={()=>{}}/>)
 const level=()=>Number((container.querySelector('.breathing-player') as HTMLElement).style.getPropertyValue('--breath-level'))
 choose(/Ровное дыхание/);start();expect(level()).toBe(0)
 advance(2000);expect(level()).toBeCloseTo(.5,3)
 advance(2000);expect(level()).toBeCloseTo(1,3)
 advance(2000);expect(level()).toBeCloseTo(.5,3)
 fireEvent.click(screen.getByRole('button',{name:'Пауза'}));const paused=level()
 advance(15000);expect(level()).toBe(paused)
 fireEvent.click(screen.getByRole('button',{name:'Продолжить'}));expect(level()).toBe(paused)
 expect(screen.getByRole('status').textContent).toBe('Вдох')
})
