import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Food, { resetPlanCache } from './Food'
import { RECIPE_PHOTOS } from './DishPhoto'
import { api } from './telegram'
vi.mock('./telegram', () => ({ api: vi.fn(), publicGet: vi.fn(), postJson: (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) }), putJson: (body: unknown) => ({ method: 'PUT', body: JSON.stringify(body) }), ApiError: Error, tg: undefined }))
afterEach(() => { cleanup(); resetPlanCache() })
test('план на день показывает блюдо и записывает его по галочке', async () => {
  const meal = { id: 'rice', name: 'Рис с курицей', meal: 'lunch', completed: false, nutrition: { kcal: 420, protein_g: 30, fat_g: 10, carbs_g: 50 } }
  const mock = vi.mocked(api)
  mock.mockImplementation(async (path) => path === '/api/meal-plan/today' ? { finished: false, day: 1, meals: [meal] } as never : null)
  const refresh = vi.fn().mockResolvedValue(undefined)
  render(<Food day={{ date: '2026-11-15', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }} canEdit onAdd={vi.fn()} onDelete={vi.fn()} onPlanLogged={refresh} />)
  const check = await screen.findByRole('checkbox', { name: 'Отметить: Рис с курицей' })
  fireEvent.click(check)
  await waitFor(() => expect(mock).toHaveBeenCalledWith('/api/meal-plan/today/0', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ completed: true, away: false }) })))
  await waitFor(() => expect(refresh).toHaveBeenCalled())
})

test('дневник открывает рецепт без записи еды и показывает весь сохранённый рацион', async () => {
  const { createMealPlan } = await import('./mealPrototype')
  const input = { days: 7, calories: 2200, allergies: '', liked: '', disliked: '' }
  const plan = createMealPlan(input)
  const meals = plan.days[0].meals.map(meal => ({ ...meal, completed: false }))
  const breakfast = meals[0]
  const mock = vi.mocked(api)
  mock.mockClear()
  mock.mockImplementation(async path => {
    if (path === '/api/meal-plan/today') return { finished: false, day: 1, meals } as never
    if (path === '/api/meal-plan') return { plan, input } as never
    return null
  })
  render(<Food day={{ date: '2026-11-15', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }} canEdit onAdd={vi.fn()} onDelete={vi.fn()} />)
  const open = await screen.findByRole('button', { name: `Открыть Завтрак — ${breakfast.name}` })
  expect(open.querySelector('img')?.getAttribute('src')).toEqual(RECIPE_PHOTOS.has(breakfast.id) ? `/images/recipes/${breakfast.id}.jpg` : expect.stringMatching(/^\/emoji\//)) // a dish waiting for its photo shows an icon
  fireEvent.click(open)
  expect(await screen.findByRole('dialog', { name: breakfast.name })).toBeTruthy() // the recipe card loads with the planner
  expect(screen.getByText('Как приготовить')).toBeTruthy()
  expect(screen.getByText('Ингредиенты на порцию')).toBeTruthy()
  if (RECIPE_PHOTOS.has(breakfast.id)) {
    fireEvent.click(screen.getByRole('button', { name: `Увеличить фото: ${breakfast.name}` }))
    expect(screen.getByRole('dialog',{name:`Фото: ${breakfast.name}`}).querySelector('img')?.getAttribute('src')).toBe(`/images/recipes/${breakfast.id}.jpg`)
    fireEvent.click(screen.getByRole('button',{name:'Закрыть фото'}))
    expect(screen.getByRole('dialog',{name:breakfast.name})).toBeTruthy()
  }
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть рецепт' }))
  expect(mock.mock.calls.some(([path, init]) => path.includes('/today/') || init?.method === 'PUT')).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: /Весь рацион/ }))
  const lastDay = await screen.findByRole('button', { name: 'Открыть день 7' })
  expect(screen.getAllByRole('button', { name: /Открыть день/ })).toHaveLength(7)
  fireEvent.click(lastDay)
  expect(screen.getByRole('heading', { name: 'День 7' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /^Открыть Ужин/ }))
  expect(screen.getByRole('dialog')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть рецепт' }))
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  expect(screen.getByRole('heading', { name: 'Питание' })).toBeTruthy()
})

test('перекус из рациона виден, даже когда перекусов ещё не было; законченный рацион предлагает следующий', async () => {
  const { createMealPlan } = await import('./mealPrototype')
  const input = { days: 3, calories: 3000, allergies: '', liked: '', disliked: '' }
  const plan = createMealPlan(input)
  const meals = plan.days[0].meals.map(meal => ({ ...meal, completed: false }))
  const snack = meals.find(m => m.meal === 'snack')!
  const mock = vi.mocked(api)
  let finished = false
  mock.mockImplementation(async path => {
    if (path === '/api/meal-plan/today') return (finished ? { finished: true, meals: [] } : { finished: false, day: 1, meals }) as never
    if (path === '/api/subscription') return { active: true, expires_at: null, checkout_available: false } as never
    if (path === '/api/meal-plan') return { plan, input } as never
    return null
  })
  const day = { date: '2026-11-15', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }
  const view = render(<Food day={day} canEdit onAdd={vi.fn()} onDelete={vi.fn()} />)
  expect(await screen.findByRole('button', { name: `Открыть Перекус — ${snack.name}` })).toBeTruthy()
  view.unmount()
  finished = true
  render(<Food day={day} canEdit onAdd={vi.fn()} onDelete={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Составить следующий' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Составить рацион' }))
  expect(await screen.findByText(/Новый рацион с теми же настройками/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Сохранить и использовать рацион' })).toBeTruthy()
})

test('«Ем вне дома» снимает блюдо рациона на сегодня и открывает запись еды', async () => {
  const meal = { id: 'rice', name: 'Рис с курицей', meal: 'lunch', completed: false, nutrition: { kcal: 420, protein_g: 30, fat_g: 10, carbs_g: 50 } }
  const mock = vi.mocked(api)
  let away = false
  mock.mockReset()
  mock.mockImplementation(async (path, init) => {
    if (path === '/api/meal-plan/today/0' && init) { away = JSON.parse(String(init.body)).away; return {} as never }
    if (path === '/api/meal-plan/today') return { finished: false, day: 1, meals: [{ ...meal, away }] } as never
    return null
  })
  render(<Food day={{ date: '2026-11-15', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }} canEdit onAdd={vi.fn()} onDelete={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Ещё: Рис с курицей' }))
  fireEvent.click(screen.getByRole('button', { name: 'Ем вне дома' }))
  await waitFor(() => expect(mock).toHaveBeenCalledWith('/api/meal-plan/today/0', expect.objectContaining({ body: JSON.stringify({ completed: false, away: true }) })))
  expect(await screen.findByText(/Сегодня вне дома/)).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Добавить продукт' })).toBeTruthy() // what was eaten instead
})


test.each([true, false])('рекомендации учитывают выбранный приём пищи: %s', async (chosen) => {
  const { mealNow } = await import('./types')
  const meal = mealNow()
  localStorage.clear()
  const mock = vi.mocked(api)
  mock.mockReset()
  mock.mockImplementation(async path => {
    if (path === '/api/meal-plan/today') return { meals: chosen ? [{ id: 'chosen', name: 'Выбранное блюдо', meal, completed: false, nutrition: { kcal: 400, protein_g: 20, fat_g: 10, carbs_g: 50 } }] : [] } as never
    if (path === `/api/suggest/meal?meal_type=${meal}`) return { kcal_left: 1000, protein_left: 30, options: [{ title: 'Идея для еды', kcal: 400, protein_g: 20, items: [] }] } as never
    return null
  })
  render(<Food day={{ date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }} canEdit targets={{ calories: 2200, protein: 120, fat: 70, carbs: 270 }} onAdd={vi.fn()} onDelete={vi.fn()} onLogBatch={vi.fn()} />)
  expect(screen.queryByRole('heading', { name: /^Подсказка NEX/ })).toBeNull()
  expect(mock.mock.calls.some(([path]) => path.startsWith('/api/suggest/'))).toBe(false)
  if (chosen) await screen.findByRole('button', { name: /Открыть .*Выбранное блюдо/ })
  fireEvent.click(screen.getByRole('button', {name:/Книга рецептов/}))
  await screen.findByRole('heading',{name:'Книга рецептов'})
  expect(await screen.findByRole('heading', { name: /^Подсказка NEX/ })).toBeTruthy()
  expect(screen.queryByRole('button',{name:'Спросить NEX о питании'})).toBeNull()
  expect(screen.queryByRole('button', { name: /Идея для еды/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Идеи блюд' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('button', { name: 'Идеи блюд', expanded: true })).toBeTruthy()
  expect(screen.getByRole('button', { name: /Идея для еды/ })).toBeTruthy()

})

test('голодание доступно в закрытом по умолчанию разделе дополнительных функций', async () => {
  const mock = vi.mocked(api)
  mock.mockReset()
  mock.mockImplementation(async path => path === '/api/fasting' ? { plan: null } as never : null)
  render(<Food day={{ date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }} canEdit onAdd={vi.fn()} onDelete={vi.fn()} />)
  expect(screen.queryByText('Интервальное голодание')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Дополнительно', expanded: false }))
  expect(await screen.findByText('Интервальное голодание')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Дополнительно', expanded: true }))
  expect(screen.queryByText('Интервальное голодание')).toBeNull()
})


test('после подтверждения строка плавно сворачивается, а в раскрытом приёме доступна отмена', async () => {
  let completed = false
  let release:()=>void=()=>{}
  const pending=new Promise<void>(resolve=>{release=resolve})
  const mock = vi.mocked(api)
  mock.mockReset()
  mock.mockImplementation(async (path, init) => {
    if (path === '/api/meal-plan/today/0' && init) {
      const body=JSON.parse(String(init.body))
      if(body.completed)await pending
      completed = body.completed
      return {completed,away:false} as never
    }
    if (path === '/api/meal-plan/today') return { meals: [{ id: 'rice', name: 'Рис с курицей', meal: 'lunch', completed, nutrition: { kcal: 420, protein_g: 30, fat_g: 10, carbs_g: 50 } }] } as never
    return null
  })
  render(<Food day={{ date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }} canEdit onAdd={vi.fn()} onDelete={vi.fn()} />)
  const tick = await screen.findByRole('checkbox', { name: 'Отметить: Рис с курицей' })
  const row=tick.closest('.planned-meal')
  expect(tick.querySelector('svg')).toBeTruthy()
  expect(tick.getAttribute('aria-checked')).toBe('false')
  fireEvent.click(tick)
  expect(tick.getAttribute('aria-checked')).toBe('false')
  expect(screen.getByText('Записываем…')).toBeTruthy()
  fireEvent.click(tick)
  expect(mock.mock.calls.filter(([url,init])=>url.endsWith('/today/0')&&init?.method==='PUT')).toHaveLength(1)
  await act(async()=>release())
  await waitFor(()=>expect(row?.closest('.planned-meal-collapse')?.classList.contains('is-collapsing')).toBe(true))
  await waitFor(()=>expect(screen.queryByRole('button',{name:'Открыть Обед — Рис с курицей'})).toBeNull())
  const heading=screen.getByRole('button',{name:/^Обед/,expanded:false})
  expect(heading.hasAttribute('disabled')).toBe(false)
  fireEvent.click(heading)
  const done = await screen.findByRole('checkbox', { name: 'Отменить: Рис с курицей' })
  expect(done.closest('.meal-disclosure-content')).toBeTruthy()
  expect(done.getAttribute('aria-checked')).toBe('true')
  fireEvent.click(done)
  await screen.findByRole('checkbox', { name: 'Отметить: Рис с курицей' })
  expect(completed).toBe(false)
})

test('при ошибке записи галочка не показывает неподтверждённый результат',async()=>{
  const mock=vi.mocked(api);mock.mockReset()
  mock.mockImplementation(async(path,init)=>{
    if(path.endsWith('/today/0')&&init?.method==='PUT')throw Error('offline')
    if(path==='/api/meal-plan/today')return {meals:[{id:'rice',name:'Рис с курицей',meal:'lunch',completed:false,nutrition:{kcal:420,protein_g:30,fat_g:10,carbs_g:50}}]} as never
    return null
  })
  render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
  const tick=await screen.findByRole('checkbox',{name:'Отметить: Рис с курицей'})
  fireEvent.click(tick)
  expect(await screen.findByText(/Не удалось подтвердить запись приёма пищи/)).toBeTruthy()
  expect(tick.getAttribute('aria-checked')).toBe('false')
  expect(screen.queryByText('Записано в дневник')).toBeNull()
  expect(tick.hasAttribute('disabled')).toBe(false)
})



test('add-food tools stay behind dots; Escape and outside close only the tools', async () => {
  const mock = vi.mocked(api)
  mock.mockReset()
  mock.mockImplementation(async path => path === '/api/products/recent' || path === '/api/favorites' ? [] as never : null)
  render(<Food day={{ date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }} canEdit onAdd={vi.fn()} onDelete={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Добавить продукт: Завтрак' }))
  const dialog = screen.getByRole('dialog', { name: 'Добавить продукт' })
  expect(dialog.classList.contains('food-add-sheet')).toBe(true)
  expect(screen.queryByRole('button', { name: '+ Свой продукт' })).toBeNull()
  const more = screen.getByRole('button', { name: 'Ещё способы добавления' })
  fireEvent.click(more)
  expect(screen.getByRole('group', { name: 'Способы добавления' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: '▥ Сканировать штрихкод' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Штрихкод' })).toBeTruthy()
  expect(screen.getByRole('button', { name: '+ Свой продукт' })).toBeTruthy()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('group', { name: 'Способы добавления' })).toBeNull()
  expect(screen.getByRole('dialog', { name: 'Добавить продукт' })).toBe(dialog)
  fireEvent.click(more)
  fireEvent.pointerDown(screen.getByRole('textbox', { name: 'Поиск продукта' }))
  expect(screen.queryByRole('group', { name: 'Способы добавления' })).toBeNull()
  fireEvent.click(more)
  fireEvent.click(screen.getByRole('button', { name: 'Рецепт' }))
  expect(screen.getByPlaceholderText('Например, борщ мамин')).toBeTruthy()
  expect(screen.queryByRole('group', { name: 'Способы добавления' })).toBeNull()
})

test('both food tools render beneath meals before a slow plan response and do not duplicate saved access',async()=>{
 const mock=vi.mocked(api); mock.mockReset()
 let resolve:(value:unknown)=>void=()=>{}
 const pending=new Promise(r=>{resolve=r})
 mock.mockImplementation(async path=>path==='/api/meal-plan/today'?pending as never:null)
 render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
 const diary=screen.getByRole('heading',{name:'Приёмы пищи'})
 const plan=screen.getByRole('button',{name:/Подбор рациона/})
 const book=screen.getByRole('button',{name:/Книга рецептов/})
 expect(diary.compareDocumentPosition(plan)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
 expect(plan.compareDocumentPosition(book)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
 resolve({finished:false,meals:[]})
 const saved=await screen.findByRole('button',{name:/Весь рацион/})
 expect(saved).toBe(plan)
 expect(screen.getAllByRole('button',{name:/Весь рацион/})).toHaveLength(1)
})

test('a slow planner request cannot replace the cookbook after the user switches intent',async()=>{
 const mock=vi.mocked(api);mock.mockReset()
 let resolve:(value:unknown)=>void=()=>{}
 const pending=new Promise(r=>{resolve=r})
 mock.mockImplementation(async path=>path==='/api/meal-plan/today'?pending as never:null)
 render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:/Подбор рациона/}))
 expect(mock.mock.calls.filter(([path])=>path==='/api/meal-plan/today')).toHaveLength(1)
 fireEvent.click(screen.getByRole('button',{name:/Книга рецептов/}))
 await screen.findByRole('heading',{name:'Книга рецептов'})
 await act(async()=>{resolve(null);await pending})
 await waitFor(()=>expect(screen.getByRole('heading',{name:'Книга рецептов'})).toBeTruthy())
 expect(screen.queryByText('Для тебя и семьи')).toBeNull()
})

test('кулинарная библиотека информативна, а создание рациона явно обозначено',()=>{
  vi.mocked(api).mockResolvedValue(null as never)
  render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit={false} onAdd={vi.fn()} onDelete={vi.fn()}/>)
  const plan=screen.getByRole('button',{name:/Подбор рациона/})
  expect(plan.textContent).toContain('Мой персональный рацион')
  expect(plan.textContent).toContain('Задать цель')
  expect(plan.querySelector('.nutrition-library-action')).toBeTruthy()
  const book=screen.getByRole('button',{name:/Книга рецептов/})
  expect(book.textContent).toContain('Завтраки, обеды, ужины')
  expect(book.textContent).toContain('Фото, ингредиенты и КБЖУ')
})

test('идея блюда использует фото только для реально совпавшего рецепта, а смесь продуктов сохраняет нейтральный значок',async()=>{
  const {mealNow}=await import('./types')
  const meal=mealNow()
  localStorage.clear()
  const mock=vi.mocked(api)
  mock.mockReset()
  mock.mockImplementation(async path=>{
    if(path==='/api/meal-plan/today') return {meals:[]} as never
    if(path===`/api/suggest/meal?meal_type=${meal}`) return {kcal_left:1500,protein_left:80,options:[
      {title:'Паста с тунцом в томатном соусе',items:[{product_id:101,name:'Паста с тунцом в томатном соусе',amount_g:200}],kcal:520,protein_g:30},
      {title:'Паста с тунцом в томатном соусе, банан',items:[{product_id:101,name:'Паста с тунцом в томатном соусе',amount_g:200},{product_id:102,name:'Банан',amount_g:100}],kcal:610,protein_g:31},
    ]} as never
    return null
  })
  const log=vi.fn().mockResolvedValue(undefined)
  render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit targets={{calories:2000,protein:100,fat:70,carbs:250}} onAdd={vi.fn()} onDelete={vi.fn()} onLogBatch={log}/>)
  fireEvent.click(screen.getByRole('button',{name:/Книга рецептов/}))
  await screen.findByRole('heading',{name:/Подсказка NEX/})
  fireEvent.click(screen.getByRole('button',{name:'Идеи блюд'}))
  const exact=screen.getByText('Паста с тунцом в томатном соусе',{exact:true}).closest('button')!
  await waitFor(()=>expect(exact.querySelector('img')?.getAttribute('src')).toBe('/images/recipes/tuna-pasta.jpg'))
  const combo=screen.getByRole('button',{name:/Паста с тунцом в томатном соусе, банан/})
  expect(combo.querySelector('img')).toBeNull()
  expect(combo.querySelector('svg')).toBeTruthy()
  fireEvent.click(exact)
  await waitFor(()=>expect(log).toHaveBeenCalledWith(meal,[{product_id:101,name:'Паста с тунцом в томатном соусе',amount_g:200}]))
})

test('персональный рацион выделен машущим NEX, книга рецептов остаётся спокойным коротким переходом',async()=>{
  vi.mocked(api).mockResolvedValue(null as never)
  render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit={false} onAdd={vi.fn()} onDelete={vi.fn()}/>)
  const plan=screen.getByRole('button',{name:/Подбор рациона/})
  expect(plan.querySelector('.nutrition-plan-nex img')?.getAttribute('src')).toMatch(/\/images\/nex\/white\/happy-still\.webp/)
  expect(plan.querySelector('.nutrition-plan-nex img')?.getAttribute('alt')).toBe('')
  expect(plan.querySelector('.nutrition-plan-nex')?.getAttribute('aria-hidden')).toBe('true')
  const book=screen.getByRole('button',{name:/Книга рецептов/})
  expect(book.querySelector('.rb-entry-kicker')).toBeNull()
  expect(book.querySelector('br')).toBeNull()
  expect(book.querySelector('img')).toBeNull()
})

test('NEX объясняет почему не смог подобрать совместимое блюдо вместо безмолвного исчезновения', async()=>{
  localStorage.clear()
  vi.mocked(api).mockImplementation(async path=>{
    if(path==='/api/meal-plan/today') return {meals:[]} as never
    if(path.startsWith('/api/suggest/meal?')) return {kcal_left:900,protein_left:35,options:[],status:'unresolved_restrictions',note:'Уточни ограничения в анкете рациона.'} as never
    return null
  })
  const log=vi.fn()
  render(<Food day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit targets={{calories:2000,protein:100,fat:70,carbs:250}} onAdd={vi.fn()} onDelete={vi.fn()} onLogBatch={log}/>)
  fireEvent.click(screen.getByRole('button',{name:/Книга рецептов/}))
  expect(await screen.findByText('Уточни ограничения в анкете рациона.')).toBeTruthy()
  expect(screen.queryByRole('button',{name:'Идеи блюд'})).toBeNull()
  expect(log).not.toHaveBeenCalled()
})

test('подтверждение полноты дня только явным действием; порция по галочке не меняется от других записей', async () => {
  const meal = { id: 'rice', name: 'Рис с курицей', meal: 'lunch', completed: false, nutrition: { kcal: 420, protein_g: 30, fat_g: 10, carbs_g: 50 } }
  const now=new Date()
  const date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')
  const totals={kcal:950,protein_g:25,fat_g:10,carbs_g:70}
  const item={id:123, meal_type:'breakfast' as const, amount_g:300, logged_at:now.toISOString(),
    product:{id:123,name:'Тестовый завтрак',brand:null,category:null,kcal:300,protein_g:10,fat_g:5,carbs_g:25}, ...totals}
  const mock=vi.mocked(api)
  mock.mockReset()
  let complete=false
  mock.mockImplementation(async (path,init)=>{
    if(path==='/api/meal-plan/today')return {finished:false,day:1,meals:[meal]} as never
    if(path.startsWith('/api/food-day/review')){
      if(init?.method==='PUT')complete=JSON.parse(String(init.body)).complete
      return {day:date,complete,eligible:true,num_entries:1} as never
    }
    return null
  })
  render(<Food day={{date,items:[item],totals}} date={date} canEdit onAdd={vi.fn()} onDelete={vi.fn()} />)
  const review=await screen.findByRole('button',{name:'Все приёмы записаны'})
  expect(mock.mock.calls.some(([path,init])=>path==='/api/food-day/review'&&init?.method==='PUT')).toBe(false)
  fireEvent.click(review)
  expect(await screen.findByRole('button',{name:'Отменить подтверждение'})).toBeTruthy()
  expect(mock).toHaveBeenCalledWith('/api/food-day/review',expect.objectContaining({method:'PUT',body:JSON.stringify({day:date,complete:true})}))
  fireEvent.click(await screen.findByRole('checkbox',{name:'Отметить: Рис с курицей'}))
  await waitFor(()=>expect(mock).toHaveBeenCalledWith('/api/meal-plan/today/0',expect.objectContaining({method:'PUT',body:JSON.stringify({completed:true,away:false})})))
})

test('запланированный перекус находится в той же строке до и после записи, ручной перекус не маскируется',async()=>{
  const mock=vi.mocked(api);mock.mockReset()
  let completed=false
  const snack={id:'rice',name:'Рис с курицей',meal:'snack',nutrition:{kcal:420,protein_g:30,fat_g:10,carbs_g:50}}
  const item=(id:number,slot:string)=>({id,meal_type:'snack' as const,snack_slot:slot,amount_g:150,logged_at:new Date().toISOString(),product:{id,name:snack.name,brand:null,category:id===9?'Блюда из рациона':null,kcal:300,protein_g:20,fat_g:6,carbs_g:30},kcal:420,protein_g:30,fat_g:10,carbs_g:50})
  mock.mockImplementation(async(path,init)=>{
    if(path.endsWith('/today/0')&&init?.method==='PUT'){completed=JSON.parse(String(init.body)).completed;return {completed,away:false} as never}
    if(path==='/api/meal-plan/today')return {meals:[{...snack,completed,logged_id:completed?9:null}]} as never
    return null
  })
  const day={date:'',items:[item(8,'11:00')],totals:{kcal:420,protein_g:30,fat_g:10,carbs_g:50}}
  const props={canEdit:true,onAdd:vi.fn(),onDelete:vi.fn()}
  const view=render(<Food {...props} day={day}/>)
  const tick=await screen.findByRole('checkbox',{name:'Отметить: Рис с курицей'})
  const group=tick.closest('.meal-group')
  expect(group?.querySelector('h2')?.textContent).toBe('Перекус')
  fireEvent.click(tick)
  await waitFor(()=>expect(screen.queryByRole('checkbox',{name:'Отметить: Рис с курицей'})).toBeNull())
  await waitFor(()=>expect(screen.queryByRole('button',{name:'Открыть Перекус — Рис с курицей'})).toBeNull())
  view.rerender(<Food {...props} day={{...day,items:[...day.items,item(9,'16:00')],totals:{kcal:840,protein_g:60,fat_g:20,carbs_g:100}}}/>)
  fireEvent.click(screen.getByRole('button',{name:/^Перекус(?! 11:00)/,expanded:false}))
  const done=await screen.findByRole('checkbox',{name:'Отменить: Рис с курицей'})
  expect(done.closest('.meal-group')).toBe(group)
  expect(done.closest('.meal-disclosure-content')).toBeTruthy()
  expect(screen.getByRole('button',{name:/^Перекус 11:00/})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:/^Перекус 11:00/}))
  expect(screen.getAllByText(snack.name,{exact:true})).toHaveLength(2)
})

test('после нового открытия подтверждённое блюдо находится только в своём раскрытии; одноимённая ручная запись остаётся видимой',async()=>{
  const mock=vi.mocked(api);mock.mockReset()
  const plan={id:'rice',name:'Рис с курицей',meal:'lunch',completed:true,logged_id:9,nutrition:{kcal:420,protein_g:30,fat_g:10,carbs_g:50}}
  const item=(id:number)=>({id,meal_type:'lunch' as const,amount_g:150,logged_at:new Date().toISOString(),product:{id,name:plan.name,brand:null,category:id===9?'Блюда из рациона':null,kcal:300,protein_g:20,fat_g:6,carbs_g:30},kcal:420,protein_g:30,fat_g:10,carbs_g:50})
  mock.mockImplementation(async(path)=>path==='/api/meal-plan/today'?{meals:[plan]} as never:null)
  const day={date:'',items:[item(8),item(9)],totals:{kcal:840,protein_g:60,fat_g:20,carbs_g:100}}
  render(<Food day={day} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
  await screen.findByRole('button',{name:/Весь рацион/})
  expect(screen.queryByRole('checkbox',{name:'Отменить: Рис с курицей'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:/^Обед/,expanded:false}))
  expect(screen.getAllByText(plan.name,{exact:true})).toHaveLength(2)
  expect(screen.getByRole('checkbox',{name:'Отменить: Рис с курицей'})).toBeTruthy()
  expect(mock.mock.calls.filter(([url,init])=>url.endsWith('/today/0')&&init?.method==='PUT')).toHaveLength(0)
})

test('подтверждение закрывает только соответствующий раскрытый приём пищи',async()=>{
  const mock=vi.mocked(api);mock.mockReset()
  let completed=false
  const plan={id:'rice',name:'Рис с курицей',meal:'lunch',nutrition:{kcal:420,protein_g:30,fat_g:10,carbs_g:50}}
  const item=(id:number,meal_type:'lunch'|'breakfast')=>({id,meal_type,amount_g:150,logged_at:new Date().toISOString(),product:{id,name:'Ручная запись '+id,brand:null,category:null,kcal:300,protein_g:20,fat_g:6,carbs_g:30},kcal:420,protein_g:30,fat_g:10,carbs_g:50})
  mock.mockImplementation(async(path,init)=>{
    if(path.endsWith('/today/0')&&init?.method==='PUT'){completed=JSON.parse(String(init.body)).completed;return {completed,away:false} as never}
    if(path==='/api/meal-plan/today')return {meals:[{...plan,completed,logged_id:completed?9:null}]} as never
    return null
  })
  render(<Food day={{date:'',items:[item(1,'breakfast'),item(2,'lunch')],totals:{kcal:840,protein_g:60,fat_g:20,carbs_g:100}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:/^Завтрак/,expanded:false}))
  fireEvent.click(screen.getByRole('button',{name:/^Обед/,expanded:false}))
  fireEvent.click(await screen.findByRole('checkbox',{name:'Отметить: Рис с курицей'}))
  expect(await screen.findByRole('button',{name:/^Обед/,expanded:false})).toBeTruthy()
  expect(screen.getByRole('button',{name:/^Завтрак/,expanded:true})).toBeTruthy()
  expect(screen.queryByRole('checkbox',{name:'Отменить: Рис с курицей'})).toBeNull()
})

test('changed restrictions suppress active meal recommendations and explain rebuild', async () => {
  vi.mocked(api).mockImplementation(async path=>path==='/api/meal-plan/today'?{finished:false,meals:[],restrictions_changed:true} as never:null)
  render(<Food day={{date:'2026-11-15',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
  expect(await screen.findByText(/Ограничения изменились. Старое меню больше не предлагаем/)).toBeTruthy()
  expect(screen.getByRole('button',{name:'Пересобрать рацион'})).toBeTruthy()
  expect(screen.queryByRole('checkbox',{name:/Отметить:/})).toBeNull()
})

test('server 409 on cached plan reloads restrictions instead of showing an internet error',async()=>{
 const meal={id:'old',name:'Неактуальное блюдо',meal:'lunch',completed:false,nutrition:{kcal:420,protein_g:30,fat_g:10,carbs_g:50}}
 let invalid=false
 vi.mocked(api).mockImplementation(async(path,init)=>{
   if(path==='/api/meal-plan/today')return (invalid?{finished:false,meals:[],restrictions_changed:true}:{finished:false,day:1,meals:[meal]}) as never
   if(path==='/api/meal-plan/today/0'&&init?.method==='PUT'){invalid=true;throw Object.assign(Error('Ограничения изменились'),{status:409})}
   return null as never
 })
 render(<Food day={{date:'2026-11-15',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} canEdit onAdd={vi.fn()} onDelete={vi.fn()}/>)
 fireEvent.click(await screen.findByRole('checkbox',{name:'Отметить: Неактуальное блюдо'}))
 expect(await screen.findByText(/Ограничения изменились. Старое меню больше не предлагаем/)).toBeTruthy()
 expect(screen.queryByRole('checkbox',{name:'Отметить: Неактуальное блюдо'})).toBeNull()
 expect(screen.queryByText(/нет связи. Попробуй ещё раз/)).toBeNull()
})
