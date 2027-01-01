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

test('retail brand aliases preserve identity and store subbrand offline', async () => {
  state.api.mockResolvedValueOnce([
    p(31, 'Сосиски Молочные ГОСТ', {brand:'Черкашин и Партнёръ'}),
    p(32,'Сосиски Молочные ГОСТ', {brand:'Другой'}),
    p(33,'Слойка с клубникой', {brand:'Пятёрочка'}),
    p(34,'Слойка Лакомка с яблочной начинкой', {brand:'Пятёрочка Кафе'}),
    p(35,'Творог рассыпчатый 5%', {brand:'Вкус & Польза'}),
    p(36,'Творог 5%', {brand:'Другой'}),
    p(37,'Протеиновый батончик Strong Баноффи пай', {brand:'ProteinRex'}),
    p(38,'Макароны Перья сухие', {brand:'Макфа'}),
    p(39,'Протеиновый батончик Protein Pro Кокос 41%', {brand:'SmartBar'}),
    p(40,'Слойка Свердловская 100 г (Магнит)'),
  ])
  const { localSearch, syncCatalog, fits } = await import('./catalog')
  await syncCatalog(true)
  expect(localSearch('черкашинские сосиски').map(r=>r.id)).toEqual([31])
  expect(localSearch('5ка слойка').map(r=>r.id).sort()).toEqual([33,34])
  expect(localSearch('пятёрочка кафе слойка лакомка яблоко').map(r=>r.id)).toEqual([34])
  expect(localSearch('Вкус&Польза творог 5%').map(r=>r.id)).toEqual([35])
  expect(localSearch('вкуспольза творог').map(r=>r.id)).toEqual([35])
  expect(localSearch('протеин рекс баноффи').map(r=>r.id)).toEqual([37])
  expect(localSearch('makfa перья').map(r=>r.id)).toEqual([38])
  expect(localSearch('макфа вареные')).toEqual([])
  expect(localSearch('смартбар 41% кокос').map(r=>r.id)).toEqual([39])
  expect(localSearch('магнит слойка').map(r=>r.id)).toEqual([40])
  expect(fits(p(33,'Слойка с клубникой',{brand:'Пятёрочка'}),'пятёрочка кафе')).toBe(false)
})

test('batch 2 retail brands and dry-state constraints work in cold offline search', async () => {
  state.api.mockResolvedValueOnce([
    p(51, 'Макароны Fusilli №98 сухие', {brand:'Barilla'}),
    p(52, 'Макароны варёные'), p(53, 'Гречка Экстра Элитная сухая', {brand:'Агро-Альянс'}),
    p(54, 'Рис Басмати Gold сухой', {brand:'Мистраль'}),
    p(55, 'Сосиски с сыром', {brand:'Дымов'}),
    p(56, 'Протеиновый батончик Elon Шоколад-карамель', {brand:'Fit Kit'}),
  ])
  const { localSearch, syncCatalog } = await import('./catalog')
  await syncCatalog(true)
  expect(localSearch('барилла fusilli').map(r=>r.id)).toEqual([51])
  expect(localSearch('barilla вареные')).toEqual([])
  expect(localSearch('агро альянс гречка сухая').map(r=>r.id)).toEqual([53])
  expect(localSearch('mistral басмати').map(r=>r.id)).toEqual([54])
  expect(localSearch('dymov сосиски сыр').map(r=>r.id)).toEqual([55])
  expect(localSearch('фит кит шоколад карамель').map(r=>r.id)).toEqual([56])
  expect(localSearch('фит кит сосиски')).toEqual([])
})

test('bakery and sweet brand inputs work offline without equating hot-dog with hot-box or french dog',async()=>{
  state.api.mockResolvedValueOnce([
    p(71,'Шоколадный батончик Snickers 50,5 г (Магнит)',{brand:'Snickers'}),
    p(72,'Хот-дог с сосиской из мяса свинины на пшеничной булочке 180 г',{brand:'Магнит'}),
    p(73,'Френч-дог с сосиской из мяса говядины 160 г',{brand:'Магнит'}),
    p(74,'Оладьи по-домашнему Пятёрочка Кафе 160 г',{brand:'5.Кафе'}),
  ])
  const {syncCatalog,localSearch}=await import('./catalog');await syncCatalog(true)
  expect(localSearch('сникерс магнит').map(x=>x.id)).toEqual([71])
  expect(localSearch('хотдог магнит').map(x=>x.id)).toEqual([72])
  expect(localSearch('хот дог').map(x=>x.id)).toEqual([72])
  expect(localSearch('френч дог магнит').map(x=>x.id)).toEqual([73])
  expect(localSearch('хот-бокс магнит')).toEqual([])
  expect(localSearch('оладьи пятерочка кафе').map(x=>x.id)).toEqual([74])
})

test('all curated bakery records are searchable on a cold device using the real seed labels',async()=>{
  const records=(await import('../../content/products/bakery_expansion_20270101.json')).default
  state.api.mockResolvedValueOnce(records.map((row,i)=>({...row,id:88000+i})))
  const {syncCatalog,localSearch}=await import('./catalog');await syncCatalog(true)
  for(const [i,row] of records.entries()){
    const query=`${row.brand??''} ${row.name}`.trim()
    expect(localSearch(query,40).some(x=>x.id===88000+i),query).toBe(true)
  }
  for(const [query,label] of [['домашний пирог','Пирог домашний'],['хлеб постный','Хлеб овсяный домашний постный'],['хот-дог','Хот-дог с сосиской'],['круассан','Круассан сливочный'],['Наполеон','Торт Наполеон классический'],['Муравейник','Пирожное Муравейник'],['Сникерс','Шоколадный батончик Snickers']]){
    expect(localSearch(query,40).some(x=>x.name.includes(label)),query).toBe(true)
  }
  expect(localSearch('кутаб пятерочка курицей картофелем')).toEqual([])
  expect(localSearch('круассан 7дейс ваниль').some(x=>x.brand==='7 Days'&&x.name.includes('Ваниль'))).toBe(true)
})
