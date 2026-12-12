import { beforeEach, expect, test, vi } from 'vitest'

const p = (id: number, name: string, extra = {}) => ({ id, name, brand: null, category: null, kcal: 100, protein_g: 1, fat_g: 1, carbs_g: 1, ...extra })

beforeEach(() => { localStorage.clear(); vi.resetModules() })

test('local search: word starts, changed endings, the word before what I ate, plain before brands', async () => {
  localStorage.setItem('setly-catalog', JSON.stringify({ at: Date.now(), items: [
    p(1, 'Яйцо куриное'), p(2, 'Молоко 2.5%', { brand: 'Простоквашино' }), p(3, 'Молоко 2.5%'), p(4, 'Шоколад молочный'),
    p(5, 'Огурец свежий'), p(6, 'Гречка варёная', { mine: true }), p(7, 'Гречневая каша'),
    p(8, 'Печенье утреннее Мёд и фундук', { brand: 'Belvita', mine: true }), p(9, 'Мёд натуральный'),
  ] }))
  const { localSearch, eaten, fits } = await import('./catalog')
  expect(localSearch('яйца').map((x) => x.id)).toEqual([1]) // "яйца" finds "Яйцо"
  expect(localSearch('молоко').map((x) => x.id)).toEqual([3, 2]) // not "молочный"; the plain one first
  expect(localSearch('греч').map((x) => x.id)).toEqual([6, 7]) // what I eat first
  expect(localSearch('гречка варе').map((x) => x.id)).toEqual([6]) // ё = е, all words must match
  expect(localSearch('мёд').map((x) => x.id)).toEqual([9, 8]) // the word first, then what I ate
  expect(fits(p(10, 'Молоко Сгущеное Вареное'), 'варенье')).toBe(false) // the last answer's rows that no longer fit
  expect(fits(p(10, 'Молоко Сгущеное Вареное'), 'варен')).toBe(true)
  expect(localSearch('о')).toEqual([])
  eaten(p(5, 'Огурец свежий'))
  expect(localSearch('о').length).toBe(0)
  expect(localSearch('ог')[0].id).toBe(5)
  expect(JSON.parse(localStorage.getItem('setly-catalog')!).items[0]).toMatchObject({ id: 5, mine: true })
})

test('cached search understands the same brand spellings and fat constraints as the server', async () => {
  const items = [p(1, 'Сыр творожный Hochland'), p(2, 'Хлебцы Dr.Korner'), p(3, "Хлеб тостовый Harry's"),
    p(4, 'ISEY SKYR натуральный'), p(5, 'Творог 5% 200г'), p(6, 'Творог 2%, 180г'), p(7, 'Томаты свежие')]
  localStorage.setItem('setly-catalog', JSON.stringify({ at: Date.now(), items }))
  const { fits, localSearch } = await import('./catalog')
  expect(fits(items[0], 'сыр хохланд')).toBe(true)
  expect(fits(items[1], 'хлебцы доктор корнер')).toBe(true)
  expect(fits(items[2], 'хлеб харрис')).toBe(true)
  expect(fits(items[3], 'скайр натуральный')).toBe(true)
  expect(fits(items[6], 'помидор')).toBe(true)
  expect(localSearch('творог 2').map(x => x.id)).toEqual([6])
  expect(localSearch('сыр хохланд').map(x => x.id)).toEqual([1])
})

test('plant milk is found under its labelled drink name', async () => {
  const { fits } = await import('./catalog')
  expect(fits(p(1, 'Напиток овсяный Nemoloko классический 3.2% 1л'), 'молоко овсяное немолоко')).toBe(true)
  expect(fits(p(2, 'Молоко 2.5%'), 'молоко овсяное немолоко')).toBe(false)
})
