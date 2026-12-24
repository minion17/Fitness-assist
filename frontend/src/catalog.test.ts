import { beforeEach, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({ id: 101 as number | undefined, api: vi.fn() }))
vi.mock('./telegram', () => ({ get tgUser() { return state.id === undefined ? undefined : { id: state.id } }, api: state.api }))

const p = (id: number, name: string, extra = {}) => ({ id, name, brand: null, category: null, kcal: 100, protein_g: 1, fat_g: 1, carbs_g: 1, ...extra })

beforeEach(() => { localStorage.clear(); vi.resetModules(); state.id = 101; state.api.mockReset() })

test('local search: word starts, changed endings, the word before what I ate, plain before brands', async () => {
  localStorage.setItem('setly-catalog-v2:101', JSON.stringify({ at: Date.now(), items: [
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
  expect(JSON.parse(localStorage.getItem('setly-catalog-v2:101')!).items[0]).toMatchObject({ id: 5, mine: true })
})

test('cold offline matches exact products, brand aliases and state, not similarly spelled foods', async () => {
  state.api.mockResolvedValue([
    p(1, 'Кола без сахара'), p(2, 'Колбаса'), p(3, 'Pepsi Max (UK)', {brand:'Pepsi'}),
    p(4, 'Гречка сухая'), p(5, 'Гречка варёная'), p(6, 'Томатный кетчуп', {brand:'Heinz'}),
    p(7, 'Овсяный напиток', {brand:'Alpro'}), p(8, 'Йогурт с коллагеном'),
    p(9, 'Коллаген морской', {category:'Спортивное питание'}), p(10,'Йогурт без добавленного сахара'),
    p(11,'Молоко 2,5%'), p(12,'Молоко 25%'),
  ])
  const { localSearch, syncCatalog, fits } = await import('./catalog')
  await syncCatalog(true)
  expect(localSearch('cola').map(x => x.id)).toEqual([1])
  expect(localSearch('«пепси!»').map(x => x.id)).toEqual([3])
  expect(localSearch('гречка сухой').map(x => x.id)).toEqual([4])
  expect(localSearch('гречка отварная.').map(x => x.id)).toEqual([5])
  expect(localSearch('хайнц').map(x => x.id)).toEqual([6])
  expect(localSearch('альпро').map(x => x.id)).toEqual([7])
  expect(localSearch('collagen').map(x => x.id)).toEqual([9])
  expect(localSearch('молоко 2.5%').map(x => x.id)).toEqual([11])
  expect(fits(p(10,'Йогурт без добавленного сахара'),'йогурт без сахара')).toBe(false)
})

test('private product catalog is account-scoped, legacy cache ignored, and late responses cannot leak', async () => {
  localStorage.setItem('setly-catalog', JSON.stringify({at: Date.now(), items:[p(91,'Секрет legacy')]}))
  const { localSearch, eaten, syncCatalog, known, remember } = await import('./catalog')
  expect(localSearch('секрет')).toEqual([])
  eaten(p(11,'Секрет A'))
  expect(localSearch('секрет').map(x=>x.id)).toEqual([11])
  expect(known.get(11)?.id).toBe(11)
  let finish: (value: unknown) => void = () => {}
  state.api.mockImplementationOnce(() => new Promise(resolve => {finish = resolve}))
  const pending = syncCatalog(true)
  state.id = 102
  expect(localSearch('секрет')).toEqual([])
  expect(known.get(11)).toBeUndefined()
  eaten(p(12,'Секрет B'))
  finish([p(13,'Секрет поздний A')]); await pending
  expect(localSearch('секрет').map(x=>x.id)).toEqual([12])
  state.id = undefined
  expect(localSearch('секрет')).toEqual([])
  remember(p(12,'Секрет B')); eaten(p(14,'Секрет анонимный'))
  expect(known.size).toBe(0)
  expect(localSearch('секрет')).toEqual([])
  state.id = 101
  expect(localSearch('секрет').map(x=>x.id)).toEqual([11])
})

test('supplement search includes own products but not unrelated public foods or other account', async () => {
  const personal = p(21, 'Коллаген личный', {category:'Мои продукты'})
  const creatine = p(22, 'Креатин личный', {category:'Мои продукты'})
  const sports = p(23, 'Коллаген морской', {category:'Спортивное питание'})
  const yogurt = p(24, 'Йогурт с коллагеном', {category:'Молочные продукты'})
  state.api.mockResolvedValueOnce([personal, creatine, sports, yogurt])
  const { localSearch, syncCatalog, fits } = await import('./catalog')
  await syncCatalog(true)
  expect(localSearch('collagen').map(x=>x.id).sort()).toEqual([21,23])
  expect(localSearch('creatine').map(x=>x.id)).toEqual([22])
  expect(fits(personal,'коллаген')).toBe(true)
  expect(fits(yogurt,'коллаген')).toBe(false)
  state.id = 102
  state.api.mockResolvedValueOnce([sports, yogurt])
  await syncCatalog(true)
  expect(localSearch('коллаген').map(x=>x.id)).toEqual([23])
  state.id = undefined
  expect(localSearch('коллаген')).toEqual([])
  expect(fits(personal,'коллаген')).toBe(false)
})
