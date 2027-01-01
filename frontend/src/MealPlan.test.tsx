/// <reference types="node" />
import { existsSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MealPlan from './MealPlan'
import { RECIPE_PHOTOS, RECIPES } from './mealCatalog'
import { api } from './telegram'
import { calculateTargets, type ProfileData } from './profile'

vi.mock('./telegram', () => ({ api: vi.fn(), putJson: (body: unknown) => ({ method: 'PUT', body: JSON.stringify(body) }) }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }))
/** Through the remaining questions to the last one, about allergies. */
function toLimits() {
  for (let i = 0; i < 12 && !screen.queryByRole('button', { name: 'Посмотреть ответы' }); i++) next()
}
/** …and on to the review screen, with "no allergy" ticked if nothing is chosen. */
function toReview() {
  toLimits()
  const none = screen.queryByLabelText(/у меня нет пищевой аллергии/i) as HTMLInputElement | null
  if (none && !none.checked) fireEvent.click(none)
  fireEvent.click(screen.getByRole('button', { name: 'Посмотреть ответы' }))
}
function build() {
  toReview()
  fireEvent.click(screen.getByRole('button', { name: 'Составить рацион' }))
}

describe('анкета подбора рациона', () => {
  it('проводит через вопросы и показывает ответы для проверки', () => {
    render(<MealPlan onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '7 дней' }))
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Снизить вес' }))
    toLimits()
    fireEvent.change(screen.getByLabelText('Что ещё не ешь'), { target: { value: 'грибы' } })
    fireEvent.change(screen.getByLabelText('Другая аллергия'), { target: { value: 'орехи' } })
    fireEvent.click(screen.getByRole('button', { name: 'Посмотреть ответы' }))
    expect(screen.getByText('грибы')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Составить рацион' }))
    expect(screen.getByText('Список продуктов')).toBeTruthy()
    expect(screen.getByRole('group',{name:'Показатели рациона'}).textContent).toMatch(/Продукты≈ .* ₽на весь срок/)
  })

  it('показывает состав блюд и список продуктов в демонстрации', () => {
    render(<MealPlan onClose={vi.fn()} />)
    build()
    expect(screen.getByRole('button', { name: 'Открыть день 1' })).toBeTruthy()
    expect(screen.getByText('Список продуктов')).toBeTruthy()
    expect(screen.getByText(/Смета по справочным ценам.*без онлайн-проверки/i)).toBeTruthy()
  })

  it('загружает и сохраняет ответы в аккаунте', async () => {
    vi.mocked(api).mockImplementation(async (url, options) => url === '/api/meal-plan' ? null : options ? {} : { days: 3, goal: 'weight_loss', allergies: '', liked: 'рис', disliked: '', budget: 3000, current_spend: null })
    render(<MealPlan onClose={vi.fn()} canEdit healthConsent />)
    await waitFor(() => expect(screen.getByRole('button', { name: '3 дня' }).getAttribute('aria-pressed')).toBe('true'))
    toReview()
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить ответы' }))
    await waitFor(() => expect(screen.getByText('Ответы сохранены')).toBeTruthy())
    expect(vi.mocked(api)).toHaveBeenCalledWith('/api/meal-preferences', expect.objectContaining({ method: 'PUT' }))
  })
})

it('не спрашивает то, что есть в профиле, а цель меняется на проверке', () => {
  render(<MealPlan onClose={vi.fn()} profile={{ sex: 'male', birth_year: 1995, height_cm: 185, weight_kg: 93, activity: 'very_high', goal: 'maintenance' }} />)
  expect(screen.getByText('Осталось 8 вопросов')).toBeTruthy() // no goal, no sex
  toReview()
  fireEvent.click(screen.getByRole('button', { name: 'Набрать вес' }))
  expect(screen.getByText(/ориентир.*4[0-9]{3} ккал/i)).toBeTruthy()
})

it('заменяет блюдо на выбранное и пересчитывает список продуктов', () => {
  render(<MealPlan onClose={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: '1 день' }))
  build()
  const basket = screen.getByText('Список продуктов').closest('details')!
  expect(basket.open).toBe(false)
  fireEvent.click(basket.querySelector('summary')!)
  const category = screen.getByRole('combobox', { name: 'Категория' })
  fireEvent.change(category, { target: { value: 'Крупы и гарниры' } })
  expect(basket.querySelectorAll('section')).toHaveLength(1)
  fireEvent.change(category, { target: { value: '' } })
  const shoppingBefore = screen.getByText('Список продуктов').closest('details')?.textContent
  fireEvent.click(screen.getByRole('button', { name: 'Открыть день 1' }))
  fireEvent.click(screen.getByRole('button', { name: /открыть завтрак/i }))
  const oldName = screen.getByRole('dialog').getAttribute('aria-labelledby')!
  const originalTitle = document.getElementById(oldName)?.textContent
  fireEvent.click(screen.getByRole('button', { name: /заменить блюдо/i }))
  const choices = within(screen.getByRole('region', { name: 'Чем заменить' })).getAllByRole('button').filter(b => b.className === 'replace-choice')
  expect(choices).toHaveLength(3)
  const picked = choices[1].querySelector('strong')!.textContent
  fireEvent.click(choices[1])
  expect(document.getElementById(oldName)?.textContent).toBe(picked)
  expect(picked).not.toBe(originalTitle)
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть рецепт' }))
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  expect(screen.getByText('Список продуктов').closest('details')?.textContent).not.toBe(shoppingBefore)
})

it('позволяет выбрать семью, совместные приёмы и тип питания', () => {
  render(<MealPlan onClose={vi.fn()} />)
  next(); next()
  expect(screen.getByText(/Кто будет есть/)).toBeTruthy()
  fireEvent.change(screen.getByRole('slider', { name: 'Количество человек' }), { target: { value: '2' } })
  next()
  expect(screen.getByText(/приёмы пищи/i)).toBeTruthy()
})

it('учитывает тип питания и общий обед при составлении рациона', () => {
  render(<MealPlan onClose={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: '1 день' }))
  next(); next()
  fireEvent.change(screen.getByRole('slider', { name: 'Количество человек' }), { target: { value: '2' } })
  next()
  fireEvent.click(screen.getByRole('button', { name: /Завтрак/ }))
  fireEvent.click(screen.getByRole('button', { name: /Ужин/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Для всей семьи' }))
  for (let i = 0; i < 6 && !screen.queryByRole('button', { name: /Вегетарианство/ }); i++) next()
  fireEvent.click(screen.getByRole('button', { name: /Вегетарианство/ }))
  build()
  fireEvent.click(screen.getByRole('button', { name: 'Открыть день 1' }))
  expect(screen.getAllByRole('button', { name: /^открыть/i })).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: /открыть обед/i }))
  expect(screen.getByText(/обед · на 2 чел/i)).toBeTruthy()
})

it('предлагает выбрать удобную частоту готовки', () => {
  render(<MealPlan onClose={vi.fn()} />)
  for (let i = 0; i < 3; i++) next()
  expect(screen.getByRole('heading', { name: /как тебе удобнее готовить/i })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /на несколько дней/i }))
  fireEvent.click(screen.getByRole('button', { name: 'На 7 дней' }))
  expect(screen.getByRole('button', { name: 'На 7 дней' }).getAttribute('aria-pressed')).toBe('true')
})

it('сохраняет рацион, открывает его повторно и составляет следующий', async () => {
  let stored: unknown = null
  vi.mocked(api).mockImplementation(async (url, options) => {
    if (url === '/api/meal-preferences') return null
    if (url === '/api/meal-plan' && options) { stored = JSON.parse(String(options.body)); return stored }
    return stored
  })
  const view = render(<MealPlan onClose={vi.fn()} canEdit />)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Продолжить' }).hasAttribute('disabled')).toBe(false))
  fireEvent.click(screen.getByRole('button', { name: '1 день' }))
  toReview()
  fireEvent.change(screen.getByLabelText('Свой дневной ориентир, ккал'), { target: { value: '3300' } })
  fireEvent.click(screen.getByRole('button', { name: 'Составить рацион' }))
  expect(screen.getByRole('group',{name:'Показатели рациона'}).textContent).toContain('Ориентир3300ккал в день')
  expect(screen.getByText(/Добавили перекус/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и использовать рацион' }))
  await waitFor(() => expect(screen.getByText('Рацион сохранён в твоём профиле.')).toBeTruthy())
  view.unmount()
  render(<MealPlan onClose={vi.fn()} canEdit />)
  fireEvent.click(await screen.findByRole('button', { name: 'Открыть сохранённый рацион' }))
  expect(screen.getByRole('group',{name:'Показатели рациона'}).textContent).toContain('Ориентир3300ккал в день')
  const before = screen.getByRole('button', { name: 'Открыть день 1' }).textContent
  const oldBasket=(stored as {plan:{basketCostRub:number}}).plan.basketCostRub
  fireEvent.click(screen.getByRole('button', { name: 'Составить следующий рацион' }))
  await waitFor(()=>expect(screen.getByRole('button', { name: 'Открыть день 1' }).textContent).not.toBe(before))
  const message=screen.getByText(/Новые блюда: [1-9]\d* из \d+/).textContent
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и использовать рацион' }))
  await waitFor(()=>expect(screen.getByText('Рацион сохранён в твоём профиле.')).toBeTruthy())
  const delta=(stored as {plan:{basketCostRub:number}}).plan.basketCostRub-oldBasket
  if(Math.abs(delta)>=50)expect(message).toContain(`Смета корзины: ${delta>0?'+':'−'}${Math.round(Math.abs(delta)).toLocaleString('ru-RU')} ₽ к прошлому рациону.`)
})

it('для одного человека пропускает выбор общих приёмов и возвращается обратно', () => {
  render(<MealPlan onClose={vi.fn()} />)
  for (let i = 0; i < 3; i++) next()
  expect(screen.getByRole('heading', { name: /как тебе удобнее готовить/i })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  expect(screen.getByRole('slider', { name: 'Количество человек' })).toBeTruthy()
})

it('для семьи предлагает выбрать общие приёмы пищи', () => {
  render(<MealPlan onClose={vi.fn()} />)
  next(); next()
  fireEvent.change(screen.getByRole('slider', { name: 'Количество человек' }), { target: { value: '3' } })
  next()
  expect(screen.getByRole('heading', { name: /приёмы пищи/i })).toBeTruthy()
})

it('ползунки сохраняют цель, число людей и обе суммы в анкете', () => {
  render(<MealPlan onClose={vi.fn()} />)
  next()
  fireEvent.change(screen.getByRole('slider', { name: 'Цель' }), { target: { value: '2' } })
  expect(screen.getByRole('button', { name: 'Набрать вес' }).getAttribute('aria-pressed')).toBe('true')
  next()
  fireEvent.change(screen.getByRole('slider', { name: 'Количество человек' }), { target: { value: '2' } })
  for (let i = 0; i < 6 && !screen.queryByRole('slider', { name: 'Желаемый бюджет' }); i++) next()
  fireEvent.change(screen.getByRole('slider', { name: 'Желаемый бюджет' }), { target: { value: '8000' } })
  fireEvent.change(screen.getByRole('slider', { name: 'Сколько тратишь сейчас' }), { target: { value: '5000' } })
  toReview()
  expect(screen.getByText('8000 ₽')).toBeTruthy()
  expect(screen.getByText('5000 ₽ в неделю')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Набрать вес' }).getAttribute('aria-pressed')).toBe('true')
})

it('подготовлены фотографии для 25 блюд рациона', () => {
  const ids = ['tofu-buckwheat', 'tofu-rice', 'yogurt-berries', 'kefir-banana', 'cheese-sandwich', 'apple-peanut',
    'hummus-crispbread', 'curd-honey', 'peanut-crispbread', 'eggs-cucumber', 'tofu-scramble', 'chickpea-salad',
    'lavash-tofu', 'lentil-tofu', 'liver-buckwheat', 'lentil-egg', 'chicken-lentils', 'edamame', 'soy-banana',
    'curd-omelette', 'yogurt-oats', 'soy-protein-shake', 'oats-soy-protein', 'mung-tofu', 'feta-chickpea-salad']
  for (const id of ids) expect(existsSync(`public/images/recipes/${id}.jpg`), id).toBe(true)
})

// All built-in catalog recipes have illustrations. DishPhoto still provides
// the icon fallback for unknown IDs.
it('каждая карточка вкуса из каталога показывает собственное фото блюда', { timeout: 90000 }, () => {
  render(<MealPlan onClose={vi.fn()} />)
  for (let i = 0; i < 12 && !screen.queryByText('Что тебе нравится?'); i++) next()
  fireEvent.click(screen.getByRole('button', { name: 'Все блюда списком' }))
  // Query the accessibility tree once: hundreds of full-tree scans made this
  // test time out on slower CI even though every assertion was valid.
  const images = screen.getAllByRole('img', { name: /^Пример блюда: / })
  const imagesByName = new Map(images.map(image => [image.getAttribute('aria-label') ?? image.getAttribute('alt'), image]))
  expect(images).toHaveLength(RECIPES.length)
  expect(imagesByName.size).toBe(images.length)
  for (const recipe of RECIPES) {
    const image = imagesByName.get(`Пример блюда: ${recipe.name}`)
    expect(image, recipe.id).toBeTruthy()
    expect(RECIPE_PHOTOS.has(recipe.id), recipe.id).toBe(true)
    expect(existsSync(`public/images/recipes/${recipe.id}.jpg`), recipe.id).toBe(true)
    expect(image?.getAttribute('src'), recipe.id).toBe(`/images/recipes/${recipe.id}.jpg`)
  }
  expect(RECIPES.filter(r => r.meal === 'snack').length).toBeGreaterThanOrEqual(6)
  // a tap marks, a second tap unmarks
  const tile = within(document.querySelector('.taste-row') as HTMLElement).getByRole('button', { name: new RegExp(RECIPES[0].name) })
  fireEvent.click(tile)
  expect(tile.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByText('Хочу: 1 · не моё: 0')).toBeTruthy()
  fireEvent.click(tile)
  expect(tile.getAttribute('aria-pressed')).toBe('false')
})

it('открывает отдельный день и карточку блюда, затем возвращается к списку дней', () => {
  render(<MealPlan onClose={vi.fn()} />)
  build()
  fireEvent.click(screen.getByRole('button', { name: /открыть день 1/i }))
  expect(screen.getByRole('heading', { name: 'День 1' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /открыть завтрак/i }))
  expect(screen.getByRole('dialog')).toBeTruthy()
  expect(screen.getByText('Ингредиенты на порцию')).toBeTruthy()
  expect(screen.getByText('Как приготовить')).toBeTruthy()
  expect(screen.getByRole('img', { name: /пример блюда/i })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть рецепт' }))
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  expect(screen.getByRole('button', { name: /открыть день 1/i })).toBeTruthy()
})

it('блюда для выбора идут рядами по видам и только подходящие типу питания', () => {
  render(<MealPlan onClose={vi.fn()} />)
  for (let i = 0; i < 12 && !screen.queryByRole('button', { name: /Вегетарианство/ }); i++) next()
  fireEvent.click(screen.getByRole('button', { name: /Веганство/ }))
  for (let i = 0; i < 3 && !screen.queryByText('Что тебе нравится?'); i++) next()
  fireEvent.click(screen.getByRole('button', { name: 'Все блюда списком' }))
  expect(document.querySelectorAll('.taste-row')).toHaveLength(3)
  expect(screen.queryByRole('button', { name: /Гуляш/ })).toBeNull()
  expect(screen.queryByRole('button', { name: /Сырники/ })).toBeNull()
  expect(screen.getByRole('button', { name: /Тофу с гречкой/ })).toBeTruthy()
})

it('при готовке на несколько дней у соседних дней разные фото', () => {
  render(<MealPlan onClose={vi.fn()} />)
  for (let i = 0; i < 3; i++) next()
  fireEvent.click(screen.getByRole('button', { name: /на несколько дней/i }))
  fireEvent.click(screen.getByRole('button', { name: 'На 7 дней' }))
  build()
  const photos = screen.getAllByRole('button', { name: /^Открыть день/ }).map(b => b.querySelector('img')?.getAttribute('src'))
  expect(photos.slice(1).every((src, i) => src !== photos[i])).toBe(true)
})

it('сохраняет рацион с выбранного дня, а список покупок — в штуках и сырым весом', async () => {
  const sent: Record<string, unknown>[] = []
  vi.mocked(api).mockImplementation(async (url, options) => {
    if (url === '/api/meal-plan' && options) { const body = JSON.parse(String(options.body)); sent.push(body); return body }
    return null
  })
  render(<MealPlan onClose={vi.fn()} canEdit />)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Продолжить' }).hasAttribute('disabled')).toBe(false))
  for (let i = 0; i < 3 && !screen.queryByRole('heading', { name: /как тебе удобнее готовить/i }); i++) next()
  fireEvent.click(screen.getByLabelText(/только быстрые блюда/i))
  build()
  const basket = screen.getByText('Список продуктов').closest('details')!
  expect(basket.textContent).not.toMatch(/отварн|запеч|в мундире/i)
  expect(basket.textContent).toMatch(/Яйца\d+ шт|Банан\d+ шт|Яблоко\d+ шт/)
  fireEvent.click(screen.getByRole('radio', { name: 'Завтра' }))
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и использовать рацион' }))
  await waitFor(() => expect(sent).toHaveLength(1))
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1)
  expect(sent[0].start).toBe(tomorrow.toLocaleDateString('sv-SE'))
  expect((sent[0].input as { quick?: boolean }).quick).toBe(true)
})

it('пересобирает день одной кнопкой', () => {
  render(<MealPlan onClose={vi.fn()} />)
  for (let i = 0; i < 3; i++) next()
  fireEvent.click(screen.getByRole('button', { name: /Разные блюда/ }))
  build()
  fireEvent.click(screen.getByRole('button', { name: 'Открыть день 2' }))
  const before = screen.getAllByRole('button', { name: /^Открыть / }).map(b => b.getAttribute('aria-label'))
  fireEvent.click(screen.getByRole('button', { name: 'Пересобрать день' }))
  const after = screen.getAllByRole('button', { name: /^Открыть / }).map(b => b.getAttribute('aria-label'))
  expect(after.every((label, i) => label !== before[i])).toBe(true)
})

it('аллергии и «не ем» отмечаются кнопками, непонятная аллергия останавливает', () => {
  render(<MealPlan onClose={vi.fn()} />)
  toLimits()
  fireEvent.click(screen.getByRole('button', { name: 'Посмотреть ответы' }))
  expect(screen.getByRole('alert').textContent).toMatch(/подтверди, что её нет/)
  fireEvent.click(within(screen.getByRole('group', { name: 'Аллергия' })).getByRole('button', { name: 'Орехи' }))
  fireEvent.change(screen.getByLabelText('Другая аллергия'), { target: { value: 'неизвестный' } })
  fireEvent.click(screen.getByRole('button', { name: 'Посмотреть ответы' }))
  expect(screen.getByRole('alert').textContent).toMatch(/неизвестный/)
  fireEvent.change(screen.getByLabelText('Другая аллергия'), { target: { value: '' } })
  fireEvent.click(within(screen.getByRole('group', { name: 'Не ем' })).getByRole('button', { name: 'Рыба' }))
  fireEvent.click(screen.getByRole('button', { name: 'Посмотреть ответы' }))
  expect(screen.getByText('орехи')).toBeTruthy()
  expect(screen.getByText('рыба')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Составить рацион' }))
  const basket = screen.getByText('Список продуктов').closest('details')!.textContent
  expect(basket).not.toMatch(/Арахис|Грецкий|Минтай|Треска|Тунец/)
})

it('бюджет подсказывает, на что хватит суммы', () => {
  render(<MealPlan onClose={vi.fn()} />)
  for (let i = 0; i < 8 && !screen.queryByRole('slider', { name: 'Желаемый бюджет' }); i++) next()
  expect(screen.getByRole('status').textContent).toMatch(/без лимита выходит ≈/)
  fireEvent.click(screen.getByRole('button', { name: /Сбалансированно/ }))
  expect(screen.getByRole('status').textContent).toMatch(/Найдены варианты близко|Бюджет покрывает|белок может быть ниже/)
  fireEvent.change(screen.getByRole('slider', { name: 'Желаемый бюджет' }), { target: { value: '300' } })
  expect(screen.getByRole('status').textContent).toMatch(/В проверенных вариантах минимум ≈/)
})

it('в семье можно указать детей, их число не больше остальных', () => {
  render(<MealPlan onClose={vi.fn()} />)
  next(); next()
  expect(screen.queryByRole('slider', { name: 'Из них детей' })).toBeNull()
  fireEvent.change(screen.getByRole('slider', { name: 'Количество человек' }), { target: { value: '3' } })
  fireEvent.change(screen.getByRole('slider', { name: 'Из них детей' }), { target: { value: '2' } })
  fireEvent.change(screen.getByRole('slider', { name: 'Количество человек' }), { target: { value: '2' } })
  expect(screen.getByText('Из них детей: 1')).toBeTruthy() // clamped
  next()
  fireEvent.click(screen.getAllByRole('button', { name: 'Для всей семьи' })[2]) // dinner
  toReview()
  expect(screen.getByText('2, из них детей 1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Составить рацион' }))
  expect(screen.getByText(/детские — около 60% взрослой/)).toBeTruthy()
})

it('отмеченное «есть дома» уходит из суммы, отделы идут по ходу магазина', () => {
  render(<MealPlan onClose={vi.fn()} />)
  build()
  const basket = screen.getByText('Список продуктов').closest('details')!
  const titles = [...basket.querySelectorAll('section h3')].map(h => h.firstChild?.textContent)
  expect(titles.indexOf('Овощи')).toBeLessThan(titles.indexOf('Молочные продукты'))
  const box = within(basket).getAllByRole('checkbox')[0]
  fireEvent.click(box)
  expect(screen.getByText('Часть продуктов есть дома').parentElement?.textContent).toMatch(/Докупить ≈ .* ₽Часть продуктов есть дома/)
  expect(basket.textContent).toMatch(/1 дома/)
  fireEvent.click(box)
  expect(screen.queryByText('Часть продуктов есть дома')).toBeNull()
  localStorage.clear()
})

it('дни тренировок из профиля помечены, порции на них больше', () => {
  render(<MealPlan onClose={vi.fn()} profile={{ sex: 'male', birth_year: 1995, height_cm: 180, weight_kg: 80, activity: 'moderate', goal: 'maintenance', training_days: [0, 2, 4] }} />)
  build()
  expect(screen.getByText(/В дни тренировок ориентир углеводов выше на 60 г/)).toBeTruthy()
  expect(document.querySelectorAll('.plan-day-tag')).toHaveLength(3)
})

it('берёт базовую норму профиля, даже когда сегодня тренировочный день', () => {
  render(<MealPlan onClose={vi.fn()} profile={{ sex: 'male', birth_year: 1995, height_cm: 180, weight_kg: 80, activity: 'moderate', goal: 'maintenance', training_days: [0, 2, 4],
    targets: { calories: 2440, protein: 130, fat: 70, carbs: 300 }, targets_base: { calories: 2200, protein: 130, fat: 70, carbs: 240 } }} />)
  build()
  expect(screen.getByRole('group',{name:'Показатели рациона'}).textContent).toContain('Ориентир2200ккал в день')
})

it('рассчитывает базовую норму, если сервер прислал только сегодняшнюю', () => {
  const profile: ProfileData = { sex: 'male', birth_year: 1995, height_cm: 180, weight_kg: 80, activity: 'moderate', goal: 'maintenance', training_days: [0, 2, 4],
    targets: { calories: 2440, protein: 130, fat: 70, carbs: 300 } }
  render(<MealPlan onClose={vi.fn()} profile={profile} />)
  build()
  expect(screen.getByRole('group',{name:'Показатели рациона'}).textContent).toContain(`Ориентир${calculateTargets(profile).calories}ккал в день`)
})

it('показывает уменьшенную прибавку при шести тренировках в неделю', () => {
  render(<MealPlan onClose={vi.fn()} profile={{ sex: 'male', birth_year: 1995, height_cm: 180, weight_kg: 80, activity: 'moderate', goal: 'maintenance', training_days: [0, 1, 2, 3, 4, 5] }} />)
  build()
  expect(screen.getByText(/В дни тренировок ориентир углеводов выше на \d+ г/)).toBeTruthy()
})

it('следующий рацион берёт норму, обновлённую по весу', async () => {
  const saved = { input: { days: 1, calories: 2400, allergies: '', disliked: '', liked: '', macros: { protein_g: 150, fat_g: 80, carbs_g: 270 } }, plan: null as unknown }
  saved.plan = (await import('./mealPrototype')).createMealPlan(saved.input)
  vi.mocked(api).mockImplementation(async (url) => url === '/api/meal-plan' ? saved : null)
  render(<MealPlan onClose={vi.fn()} canEdit renew profile={{ sex: 'male', birth_year: 1995, height_cm: 180, weight_kg: 80, activity: 'moderate', goal: 'weight_loss',
    targets: { calories: 2440, protein: 150, fat: 70, carbs: 300 }, targets_base: { calories: 2200, protein: 150, fat: 70, carbs: 240 } }} />)
  expect(await screen.findByText(/Ориентир профиля изменился: 2400 → 2200 ккал/)).toBeTruthy()
  expect(screen.getByRole('group',{name:'Показатели рациона'}).textContent).toContain('Ориентир2200ккал в день')
})

it('в дне есть план готовки, ингредиент можно заменить', () => {
  render(<MealPlan onClose={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: '3 дня' }))
  build()
  // any day will do: which dishes land where is up to the planner
  for (let day = 1; day <= 3; day++) {
    fireEvent.click(screen.getByRole('button', { name: `Открыть день ${day}` }))
    const cooking = screen.getByRole('region', { name: 'План готовки' })
    expect(cooking.textContent).toMatch(/на \d приём/)
    expect(cooking.textContent).toMatch(/по контейнер|в контейнер/)
    // a dish with something to swap
    for (const link of screen.getAllByRole('button', { name: /^Открыть / })) {
      fireEvent.click(link)
      const swap = screen.queryAllByRole('button', { name: /^Заменить: / })[0]
      if (swap) {
        fireEvent.click(swap)
        const choice = within(screen.getByRole('group', { name: /^Чем заменить: / })).getAllByRole('button')[0]
        const to = choice.textContent
        fireEvent.click(choice)
        expect(screen.getByRole('dialog').textContent).toContain(`— «${to}».`)
        return
      }
      fireEvent.click(screen.getByRole('button', { name: 'Закрыть рецепт' }))
    }
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  }
  throw new Error('no swappable ingredient')
})

it('магазин выбирается на шаге бюджета и меняет расчёт', () => {
  render(<MealPlan onClose={vi.fn()} />)
  for (let i = 0; i < 8 && !screen.queryByRole('radiogroup', { name: 'Где покупаешь продукты' }); i++) next()
  const before = screen.getByRole('status').textContent
  fireEvent.click(screen.getByRole('radio', { name: 'ВкусВилл' }))
  expect(screen.getByText(/по справочным ценам «ВкусВилла»/)).toBeTruthy()
  expect(screen.getByRole('status').textContent).not.toBe(before)
  build()
  expect(screen.getByText(/по справочным ценам сети «ВкусВилл».*по остальным — ориентир из общей базы/)).toBeTruthy()
})

it('вкусы колодой: вправо — хочу, влево — не моё, «Назад» отменяет; только блюда своего типа питания', () => {
  render(<MealPlan onClose={vi.fn()} />)
  for (let i = 0; i < 12 && !screen.queryByRole('button', { name: /Вегетарианство/ }); i++) next()
  fireEvent.click(screen.getByRole('button', { name: /Веганство/ }))
  for (let i = 0; i < 3 && !screen.queryByText('Что тебе нравится?'); i++) next()
  const first = screen.getByRole('img', { name: /^Блюдо: / }).getAttribute('aria-label') ?? screen.getByRole('img', { name: /^Блюдо: / }).getAttribute('alt')
  expect(first).not.toMatch(/Сырники|Гуляш/)
  fireEvent.click(screen.getByRole('button', { name: /^Хочу чаще: / }))
  fireEvent.click(screen.getByRole('button', { name: /^Не моё: / }))
  expect(screen.getByRole('status').textContent).toBe('Хочу: 1 · не моё: 1')
  fireEvent.click(screen.getByRole('button', { name: 'Отменить' }))
  expect(screen.getByRole('status').textContent).toBe('Хочу: 1 · не моё: 0')
})

it('пока отвечаешь, внизу видно, что выходит, а «Остальное по умолчанию» ведёт к последнему вопросу', () => {
  render(<MealPlan onClose={vi.fn()} />)
  expect(screen.queryByRole('region', { name: 'Что выходит сейчас' })).toBeNull() // the first question: nothing chosen yet
  next()
  expect(screen.getByRole('region', { name: 'Что выходит сейчас' }).textContent).toMatch(/в неделю.*ккал · белок \d+ г в день/)
  fireEvent.click(screen.getByRole('button', { name: 'Остальное по умолчанию' }))
  expect(screen.getByText('Последний вопрос')).toBeTruthy()
  expect(screen.getByText('Аллергии и что не ешь')).toBeTruthy()
})

it('рацион пересобирается: дешевле, больше белка, перемешать с закреплённым блюдом, и можно вернуть', () => {
  render(<MealPlan onClose={vi.fn()} />)
  build()
  const dishes = () => [...document.querySelectorAll('.plan-day-copy small')].map(e => e.textContent)
  fireEvent.click(screen.getByRole('button', { name: 'Открыть день 1' }))
  const breakfast = screen.getAllByRole('button', { name: /^Открыть Завтрак — / })[0].getAttribute('aria-label')!.replace('Открыть Завтрак — ', '')
  fireEvent.click(screen.getByRole('button', { name: `Закрепить: ${breakfast}` }))
  expect(screen.getByRole('button', { name: `Открепить: ${breakfast}` }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  const before = dishes()
  fireEvent.click(screen.getByRole('button', { name: /Перемешать · 1/ }))
  expect(dishes()[0]).toBe(`Завтрак: ${breakfast}`) // the locked one stays
  expect(dishes()).not.toEqual(before)
  expect(screen.getByRole('status').textContent).toMatch(/^Новые блюда/)
  fireEvent.click(screen.getByRole('button', { name: 'Вернуть как было' }))
  expect(dishes()).toEqual(before)
  fireEvent.click(screen.getByRole('button', { name: 'Больше белка' }))
  expect(screen.getByRole('status').textContent).toMatch(/белок \+\d+ г в день|лучше уже не собрать/)
})

it('renewal preserves the goal selected in the saved meal plan instead of switching to the profile goal', async () => {
  const profile:ProfileData={sex:'male',birth_year:1995,height_cm:180,weight_kg:80,activity:'moderate',goal:'maintenance'}
  const target=calculateTargets(profile,'weight_loss')
  const input={days:1,calories:target.calories,allergies:'',liked:'',disliked:'',goalLabel:'Снизить вес',macros:{protein_g:target.protein,fat_g:target.fat,carbs_g:target.carbs}}
  const plan=(await import('./mealPrototype')).createMealPlan(input)
  vi.mocked(api).mockImplementation(async url=>url==='/api/meal-plan'?{input,plan}:null)
  render(<MealPlan onClose={vi.fn()} canEdit renew profile={profile}/>)
  expect((await screen.findByRole('group',{name:'Показатели рациона'})).textContent).toContain(`Ориентир${target.calories}ккал в день`)
})

it('unsupported minor profile cannot generate a calorie-prescribed meal plan from the real form', () => {
  render(<MealPlan onClose={vi.fn()} profile={{sex:'female',birth_year:new Date().getFullYear()-16,height_cm:165,weight_kg:50,activity:'light',goal:'maintenance'}}/>)
  fireEvent.click(screen.getByRole('button',{name:'1 день'})); toReview()
  fireEvent.click(screen.getByRole('button',{name:'Составить рацион'}))
  expect(screen.getByText(/доступен с 18 лет/)).toBeTruthy()
  expect(screen.queryByText('Список продуктов')).toBeNull()
})

it('старый сохранённый рацион явно отмечен как непроверенный новой версией', async () => {
  const input={days:1,calories:2000,allergies:'',liked:'',disliked:''}
  const generated=(await import('./mealPrototype')).createMealPlan(input)
  const {catalogVersion: _version,quality: _quality,...plan}=generated
  vi.mocked(api).mockImplementation(async url=>url==='/api/meal-plan'?{input,plan}:null)
  render(<MealPlan onClose={vi.fn()} canEdit showSaved />)
  expect(await screen.findByText(/Старый рацион: расчёты ещё не проверены по актуальной базе/)).toBeTruthy()
  expect(screen.getByRole('button',{name:'Открыть день 1'})).toBeTruthy()
})

it('не скрывает сумму превышения бюджета даже если предупреждения отсутствуют', async () => {
  const input={days:1,calories:2000,allergies:'',liked:'',disliked:'',budget:0}
  const plan=(await import('./mealPrototype')).createMealPlan(input)
  expect(plan.quality?.budget).toBe('estimated_over')
  vi.mocked(api).mockImplementation(async url=>url==='/api/meal-plan'?{input,plan:{...plan,warnings:[]}}:null)
  render(<MealPlan onClose={vi.fn()} canEdit showSaved />)
  expect(await screen.findByText(/Смета выше заданного бюджета примерно на .* ₽/)).toBeTruthy()
})

it('короткий рацион показывает пропорциональный бюджет и не выдаёт закупку упаковок за недельную экономию', async()=>{
 const input={days:1,calories:2000,allergies:'',liked:'',disliked:'',budget:2800}
 const plan=(await import('./mealPrototype')).createMealPlan(input)
 vi.mocked(api).mockImplementation(async url=>url==='/api/meal-plan'?{input,plan}:url==='/api/meal-preferences'?{days:1,goal:'maintenance',allergies:'',liked:'',disliked:'',budget:2800,current_spend:99999}:null)
 render(<MealPlan onClose={vi.fn()} canEdit showSaved />)
 expect(await screen.findByText(/Бюджет на выбранный срок ≈ 400 ₽/)).toBeTruthy()
 expect(screen.getByText(/остатки упаковок можно использовать в следующие дни/)).toBeTruthy()
 expect(screen.queryByText(/в неделю меньше, чем сейчас/)).toBeNull()
})

it('показывает личный режим приёмов и не вставляет незапрошенный перекус после выбора', () => {
  render(<MealPlan onClose={vi.fn()} profile={{sex:'male',birth_year:1995,height_cm:185,weight_kg:93,activity:'high',goal:'maintenance',meals_per_day:3}} />)
  fireEvent.click(screen.getByRole('button',{name:'1 день'}))
  toReview()
  const section=screen.getByRole('group',{name:'Личный режим приёмов пищи'})
  expect(within(section).getByRole('button',{name:'Перекус'}).getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(screen.getByRole('button',{name:'Составить рацион'}))
  expect(screen.queryByText(/Добавили перекус/)).toBeFalsy()
  expect(screen.getByText(/Овощи и фрукты по меню/)).toBeTruthy()
})

it('один человек может самостоятельно добавить четвёртый приём пищи', () => {
  render(<MealPlan onClose={vi.fn()} profile={{sex:'female',birth_year:1995,height_cm:165,weight_kg:60,activity:'light',goal:'maintenance',meals_per_day:3}} />)
  fireEvent.click(screen.getByRole('button',{name:'1 день'}))
  toReview()
  const group=screen.getByRole('group',{name:'Личный режим приёмов пищи'})
  fireEvent.click(within(group).getByRole('button',{name:'Перекус'}))
  expect(within(group).getByRole('button',{name:'Перекус'}).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button',{name:'Составить рацион'}))
  fireEvent.click(screen.getByRole('button',{name:'Открыть день 1'}))
  expect(screen.getByRole('button',{name:/открыть перекус/i})).toBeTruthy()
})


it('renew combines questionnaire allergy with newly saved preference before making a new plan', async () => {
  const input={days:1,calories:2200,allergies:'',disliked:'',liked:'',dietary:'omnivore' as const}
  const plan=(await import('./mealPrototype')).createMealPlan(input)
  const mock=vi.mocked(api)
  mock.mockReset()
  mock.mockImplementation(async (url,options)=>{
    if(url==='/api/meal-preferences') return {days:1,goal:'maintenance',allergies:'глютен',liked:'',disliked:'рис',dietary_type:'vegan',budget:null,current_spend:null}
    if(url==='/api/meal-plan'&&!options)return {input,plan}
    return null
  })
  render(<MealPlan canEdit renew onClose={vi.fn()} profile={{sex:'male',birth_year:1996,height_cm:180,weight_kg:80,activity:'moderate',goal:'maintenance',allergies:['dairy']}}/>)
  expect(await screen.findByRole('button',{name:'Сохранить и использовать рацион'})).toBeTruthy()
  expect(mock.mock.calls.some(([url,options])=>url==='/api/meal-plan'&&options?.method==='PUT')).toBe(false)
  fireEvent.click(screen.getByRole('button',{name:'Сохранить и использовать рацион'}))
  await waitFor(()=>expect(mock.mock.calls.some(([url,options])=>url==='/api/meal-plan'&&options?.method==='PUT')).toBe(true))
  const call=mock.mock.calls.find(([url,options])=>url==='/api/meal-plan'&&options?.method==='PUT')!
  const actual=JSON.parse(String(call[1]?.body))
  expect(actual.input.allergies).toContain('молочное')
  expect(actual.input.allergies).toContain('глютен')
  expect(actual.input.disliked).toContain('рис')
  expect(actual.input.dietary).toBe('vegan')
})

it('результат выделяет реальные показатели в отдельном блоке, не скрывает предупреждения и раскрывает расчёты',async()=>{
  const input={days:7,calories:2200,allergies:'',liked:'',disliked:''}
  const generated=(await import('./mealPrototype')).createMealPlan(input)
  const plan={...generated,quality:{status:'best_effort' as const,energyDays:1,macroDays:2,averageMacroMisses:1,budget:'not_set' as const}}
  vi.mocked(api).mockImplementation(async path=>path==='/api/meal-plan'?{input,plan}:null)
  render(<MealPlan onClose={vi.fn()} showSaved canEdit/>)
  const figures=await screen.findByRole('group',{name:'Показатели рациона'})
  expect(within(figures).getByText('2200')).toBeTruthy()
  expect(within(figures).getByText(/ккал в день/)).toBeTruthy()
  expect(within(figures).getByText(/на весь срок/)).toBeTruthy()
  expect(screen.getByText(/Отклонение калорий более 10%/)).toBeTruthy()
  const details=screen.getByText('Подробнее о расчёте').closest('details')!
  expect(details.open).toBe(false)
  expect(screen.getByText(/При аллергии проверяй состав и следы аллергенов/)).toBeTruthy()
  const day=screen.getByRole('button',{name:'Открыть день 7'})
  expect(day.querySelectorAll('.plan-day-meal')).toHaveLength(plan.days[6].meals.length)
  expect(day.querySelector('.plan-day-energy')).toBeTruthy()
})

it('отделяет тематические подписи от фактических чисел во всём результате рациона',async()=>{
  const input={days:7,calories:2200,allergies:'',liked:'',disliked:''}
  const plan=(await import('./mealPrototype')).createMealPlan(input)
  vi.mocked(api).mockImplementation(async path=>path==='/api/meal-plan'?{input,plan}:null)
  render(<MealPlan onClose={vi.fn()} showSaved canEdit/>)
  const day=await screen.findByRole('button',{name:'Открыть день 7'})
  expect(day.querySelector('.jan-food-day-title .plan-accent-label')?.textContent).toBe('День')
  expect(day.querySelector('.jan-food-day-title .plan-value')?.textContent).toBe('7')
  expect(day.querySelector('.plan-day-energy .plan-value')?.textContent).toBe(String(plan.days[6].totals.kcal))
  expect([...day.querySelectorAll('.jan-food-day-macros .plan-accent-label')].map(x=>x.textContent)).toEqual(['Б','Ж','У'])
  expect([...day.querySelectorAll('.jan-food-day-macros .plan-value')].map(x=>x.textContent)).toEqual([plan.days[6].totals.protein_g,plan.days[6].totals.fat_g,plan.days[6].totals.carbs_g].map(String))
  expect([...day.querySelectorAll('.plan-day-meal .plan-accent-label')]).toHaveLength(plan.days[6].meals.length)
  expect(day.querySelectorAll('.plan-day-target .plan-value')).toHaveLength(4)
  expect(document.querySelector('.jan-food-poster h2 .plan-value')?.textContent).toBe('7')
  expect(document.querySelector('.plan-basket-count .plan-value')?.textContent).toBe(String(plan.shopping.length))
  fireEvent.click(day)
  expect(screen.getByRole('heading',{name:'День 7'}).querySelector('.plan-value')?.textContent).toBe('7')
  expect(document.querySelector('.plan-day-total .plan-value')?.textContent).toBe(String(plan.days[6].totals.kcal))
})

it('stale saved plan is not presented as a current safe menu after restrictions change',async()=>{
 const {createMealPlan}=await import('./mealPrototype')
 const input={days:7,calories:2200,allergies:'',liked:'',disliked:''}
 const plan=createMealPlan(input)
 vi.mocked(api).mockImplementation(async(path)=>path==='/api/meal-plan'?{input,plan,restrictions_changed:true}:null)
 render(<MealPlan onClose={vi.fn()} showSaved canEdit/>)
 expect(await screen.findByText(/Ограничения изменились. Старое меню больше не предлагаем/)).toBeTruthy()
 expect(screen.queryByRole('button',{name:'Открыть день 1'})).toBeNull()
 expect(screen.queryByText('Список продуктов')).toBeNull()
 expect(screen.getByRole('button',{name:'Пересобрать рацион'})).toBeTruthy()
})
