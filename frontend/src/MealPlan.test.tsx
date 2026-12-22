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
    expect(screen.getByText(/Продукты ≈ .* ₽ на весь срок/)).toBeTruthy()
  })

  it('показывает состав блюд и список продуктов в демонстрации', () => {
    render(<MealPlan onClose={vi.fn()} />)
    build()
    expect(screen.getByRole('button', { name: 'Открыть день 1' })).toBeTruthy()
    expect(screen.getByText('Список продуктов')).toBeTruthy()
    expect(screen.getByText(/Цены примерные, средние по рынку.*в дискаунтерах/i)).toBeTruthy()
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
  expect(screen.getByText('Ориентир — 3300 ккал в день')).toBeTruthy()
  expect(screen.getByText(/Добавили перекус/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и использовать рацион' }))
  await waitFor(() => expect(screen.getByText('Рацион сохранён в твоём профиле.')).toBeTruthy())
  view.unmount()
  render(<MealPlan onClose={vi.fn()} canEdit />)
  fireEvent.click(await screen.findByRole('button', { name: 'Открыть сохранённый рацион' }))
  expect(screen.getByText('Ориентир — 3300 ккал в день')).toBeTruthy()
  const before = screen.getByRole('button', { name: 'Открыть день 1' }).textContent
  fireEvent.click(screen.getByRole('button', { name: 'Составить следующий рацион' }))
  expect(screen.getByRole('button', { name: 'Открыть день 1' }).textContent).not.toBe(before)
  expect(screen.getByRole('button', { name: 'Сохранить и использовать рацион' })).toBeTruthy()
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

// new dishes whose photos are being made: shown with a food icon until then; take an id out once its photo is in
const PHOTO_WANTED = ['protein-pancakes', 'egg-white-omelette', 'protein-syrniki', 'protein-porridge', 'curd-frittata', 'turkey-cutlets',
  'salmon-bulgur', 'shrimp-pasta', 'squid-rice', 'beef-beans', 'chicken-shawarma', 'tuna-egg-salad', 'protein-cocoa-cream', 'tuna-sandwich',
  'protein-nice-cream', 'mug-curd-cake', 'eggs-hummus', 'protein-peanut-shake',
  'grain-curd-toast', 'ricotta-pancakes', 'egg-tortilla-wrap', 'quinoa-yogurt-bowl', 'ham-omelette', 'curd-oats-casserole', 'mushroom-omelette',
  'protein-oat-muffins', 'egg-mozzarella-toast', 'adygei-crispbread', 'chicken-quinoa-salad', 'thigh-rice-broccoli', 'mackerel-potato',
  'beef-liver-mash', 'turkey-white-beans', 'chicken-mushroom-buckwheat', 'beef-bulgur', 'tuna-rice-bowl', 'chicken-quesadilla', 'cod-curd-crust',
  'turkey-meatball-soup', 'shrimp-fried-rice', 'squid-egg-salad', 'beef-meatballs-pasta', 'grain-curd-berries', 'ricotta-protein-berries',
  'mozzarella-tomato', 'ham-lavash-roll', 'kefir-protein-shake', 'curd-banana-cocoa', 'egg-white-muffins', 'tuna-egg-crispbread',
  'buckwheat-pancakes', 'rice-flour-syrniki', 'quinoa-almond-porridge', 'chia-pudding', 'zucchini-omelette', 'potato-draniki-egg', 'rice-pumpkin-porridge', 'buckwheat-milk', 'eggs-avocado-potato', 'corn-porridge', 'curd-berries-almond', 'rice-banana-fritters', 'oats-soy-apricot', 'hummus-avocado-toast', 'millet-oatmilk-apple', 'bean-pate-toast', 'date-energy-balls', 'hummus-veggies', 'apple-almond', 'apricot-almond', 'avocado-crispbread', 'banana-peanut', 'baked-apple-walnut', 'spinach-banana-smoothie', 'eggs-pickles', 'borscht', 'shchi-chicken', 'sour-shchi-beef', 'rassolnik', 'ukha', 'solyanka-chicken', 'cheese-chicken-soup', 'pumpkin-chickpea-soup', 'cauliflower-chicken-soup', 'white-bean-soup', 'chicken-rice-egg-soup', 'mushroom-barley-soup', 'olivier-light', 'shuba-light', 'vinaigrette', 'beet-prune-salad', 'chicken-egg-cucumber-salad', 'tuna-corn-salad', 'greek-salad', 'beef-green-beans', 'cabbage-chicken-salad', 'mimosa-light', 'pork-baked-vegetables', 'pork-goulash-buckwheat', 'pork-rice-skillet', 'pork-braised-cabbage', 'pork-chop-cauliflower', 'pork-green-beans-bulgur', 'pork-french-light', 'pork-rice-noodles', 'egg-noodles-chicken', 'tuna-spinach-pasta', 'bulgur-beans-tomato', 'shrimp-rice-noodles', 'chicken-omelette-roll', 'turkey-stirfry-rice', 'salmon-tin-potato', 'bean-cheese-tortilla', 'zucchini-eggplant-chicken', 'cod-cauliflower', 'turkey-vegetable-ragout', 'steamed-chicken-cutlets', 'stuffed-zucchini-turkey', 'green-beans-egg-chicken', 'eggplant-mince-bake', 'baked-apple-curd', 'berry-kissel', 'banana-cocoa-icecream', 'oat-banana-cookies', 'curd-apricot-dessert', 'avocado-chocolate-pudding', 'baked-chicken-apples', 'turkey-buzhenina',
  'caesar-chicken', 'crab-salad-light', 'cod-liver-salad', 'seaweed-egg-salad', 'radish-egg-salad', 'chinese-cabbage-chicken', 'beef-cherry-salad', 'shrimp-avocado-salad', 'nicoise-tuna', 'salmon-rice-salad', 'turkey-orange-salad', 'beet-brynza', 'carrot-cheese-salad', 'cabbage-apple-salad', 'cucumber-tomato-sourcream', 'lentil-chicken-salad', 'quinoa-avocado-salad', 'chicken-mushroom-salad', 'liver-onion-salad', 'pork-chinese-cabbage-salad', 'egg-green-onion-salad', 'caprese', 'bean-chicken-croutons', 'celery-apple-chicken', 'tuna-red-pepper-salad', 'broccoli-egg-salad', 'baked-eggplant-salad', 'beet-pomegranate-salad', 'herring-potato-salad', 'chicken-mandarin-salad', 'okroshka-kefir', 'sorrel-shchi', 'lentil-chicken-soup', 'kharcho', 'beef-meatball-soup', 'broccoli-cheese-soup', 'beef-bean-soup', 'tomato-bean-chicken-soup', 'vegetable-zucchini-soup', 'salmon-soup', 'mushroom-cream-soup', 'turkey-noodle-soup', 'lenten-shchi-mushroom', 'pork-medallions-buckwheat', 'pork-sweet-sour', 'pork-plov', 'pork-loin-apples-bulgur', 'pork-prunes-mash', 'pork-skewers-grill', 'home-cutlets-buckwheat', 'pork-broccoli-noodles', 'pork-beans-tomato', 'pork-rolls-spinach', 'pork-barley-stew', 'pork-loin-fresh-salad', 'oats-almondmilk-apple', 'tofu-veg-toast', 'buckwheat-mushrooms-onion', 'chia-soy-apricot', 'smoothie-bowl-seeds', 'lavash-hummus-veggies', 'cashew-mandarin', 'carrot-peanut-dip', 'crispy-chickpeas', 'pumpkin-seeds-apple',
  // December 2026, second hundred (photos: Sasha)
  'lazy-vareniki', 'curd-filled-crepes', 'oat-crepe-ham', 'baked-eggs-tomato', 'lavash-khachapuri', 'ryazhenka-oats-pear', 'batat-egg-spinach', 'cream-cheese-egg-toast', 'grain-curd-cherry-oats', 'semolina-cherry-curd', 'broccoli-omelette-oven', 'potato-pepper-frittata', 'banana-syrniki-oven', 'avocado-poached-toast', 'zucchini-cheese-fritters', 'tofu-tomato-pepper', 'chia-ryazhenka-cherry', 'pear-curd-casserole', 'bran-oats-banana-peanut', 'borodinsky-hot-egg', 'trout-spinach-scramble', 'yogurt-parfait-bran', 'buckwheat-egg-onion', 'english-breakfast-light', 'oats-pumpkin-seeds', 'lagman-beef', 'paella-chicken-shrimp', 'chicken-mushroom-risotto', 'carbonara-ham', 'lavash-lasagna', 'chicken-fajitas', 'bean-rice-burrito', 'chicken-teriyaki-rice', 'chicken-curry-yogurt', 'chakhokhbili', 'beef-stroganoff-mash', 'pork-zharkoe', 'zrazy-egg-buckwheat', 'grechaniki', 'pollock-polish', 'cod-tomato-bulgur', 'salmon-teriyaki-rice', 'trout-couscous-oven', 'shrimp-garlic-noodles', 'squid-sourcream-rice', 'pollock-cutlets-mash', 'mackerel-baked-vegetables', 'pasta-bolognese', 'minestrone', 'chicken-meatball-soup', 'gazpacho-chicken', 'tabbouleh-chicken', 'shopska-chicken', 'warm-squid-salad', 'bulgur-chickpea-bowl', 'turkey-meatballs-cream', 'chicken-julienne', 'chicken-batat-brussels', 'beef-batat-chickpea', 'couscous-chicken-veg', 'chicken-leek-pasta', 'leek-potato-soup', 'pumpkin-soup-chicken', 'kholodnik-chicken', 'lentil-pumpkin-soup', 'trout-cream-soup', 'shurpa-beef', 'cabbage-lavash-pie', 'turkey-schnitzel-slaw', 'chicken-ham-rolls', 'chinese-cabbage-rolls', 'eggplant-chicken-rolls', 'ratatouille-chicken', 'rice-noodles-peanut-chicken', 'beef-egg-noodles-wok', 'turkey-chili', 'chicken-cabbage-cutlets', 'pork-pear-bulgur', 'beef-chickpea-plov', 'chicken-yogurt-skewers', 'tuna-potato-pie', 'quinoa-shrimp-avocado', 'lentil-bolognese', 'tofu-teriyaki-rice', 'chickpea-tikka', 'mushroom-stroganoff-buckwheat', 'falafel-lavash', 'potato-chicken-casserole', 'turkey-shawarma-plate', 'cod-batat-spinach', 'beef-broccoli-rice', 'chicken-pumpkin-bulgur', 'stuffed-batat-beans', 'suluguni-grill-bulgur', 'ryazhenka-bran-berries', 'pear-cream-cheese-walnut', 'baked-pear-curd', 'kefir-cherry-smoothie', 'yogurt-cranberry-almond', 'borodinsky-egg-sandwich', 'crispbread-salmon-tin', 'tahini-yogurt-dip', 'suluguni-veggies', 'baked-pumpkin-honey', 'oat-raisin-bars', 'brynza-tomato-crispbread', 'curd-herb-dip', 'cherry-curd-mousse', 'nuts-dried-fruit',
  'menemen', 'galette-ham-egg', 'french-toast-berries', 'pumpkin-fritters', 'cilbir-eggs-yogurt', 'savory-oats-egg-cheese', 'baked-oats-apple-cranberry', 'curd-herb-flatbread', 'ricotta-pear-toast', 'mushroom-toast-poached', 'omelette-spinach-feta-wrap', 'oat-banana-bread', 'cocoa-oats-banana', 'couscous-apricot-porridge', 'cheesy-polenta-egg', 'curd-radish-borodinsky', 'green-shakshuka', 'granola-yogurt-berries', 'kefir-pancakes-berries', 'avocado-baked-eggs', 'croque-monsieur', 'rice-milk-porridge-raisins', 'chinese-tomato-eggs', 'carrot-cake-oats', 'quinoa-egg-avocado', 'chicken-satay-rice', 'beef-bulgogi-rice', 'chicken-tikka-cauliflower', 'lavash-manty-pumpkin', 'chicken-pomegranate-bulgur', 'turkey-apricot-tagine', 'salmon-spinach-pasta', 'cod-fish-tacos', 'shrimp-saganaki-bulgur', 'chicken-paprikash', 'beef-mushroom-barley-pot', 'kiev-cutlet-oven', 'okonomiyaki-chicken', 'bigos', 'moussaka', 'tuna-patties-cucumber', 'turkey-burger-batat', 'dal-spinach-rice', 'chicken-enchiladas', 'pork-ramen-egg', 'chicken-pho', 'fish-solyanka', 'chicken-dumpling-soup', 'pollock-meatball-soup', 'perlotto-mushroom-chicken', 'buckwheat-kupecheski', 'chicken-broccoli-cheese-pasta', 'shrimp-zucchini-lemon-pasta', 'mac-cheese-ham-broccoli', 'potato-gnocchi-tomato', 'lavash-pizza-chicken', 'honey-soy-chicken-buckwheat', 'greek-lemon-chicken', 'turkey-kofta-couscous', 'lula-kebab-lavash', 'chicken-tabaka-salad', 'cod-spinach-cream-rice', 'mackerel-sauerkraut-apple', 'trout-beet-quinoa', 'salmon-cakes-rice', 'stuffed-squid-rice', 'shrimp-tomato-cream-rice', 'pollock-vegetable-marinade', 'mapo-tofu-rice', 'soy-eggplant-chicken-rice', 'cashew-chicken-rice', 'pork-mushroom-cream-pasta', 'pork-loin-pumpkin-pomegranate', 'beef-tacos-corn-avocado', 'chickpea-batat-tahini', 'lentil-patties-yogurt', 'lentil-shepherds-pie', 'quinoa-stuffed-peppers', 'apple-cheese-walnut', 'tzatziki-crispbread', 'liver-pate-borodinsky', 'tuna-stuffed-eggs', 'grain-curd-cranberry-seeds', 'yogurt-mandarin-almond', 'dates-peanut-stuffed', 'kefir-ayran-cucumber', 'beet-hummus-crispbread', 'guacamole-tortilla-chips', 'ricotta-berry-toast', 'cheesecake-cup-berries', 'no-bake-cocoa-oat-bites', 'ryazhenka-banana-cocoa', 'carrot-apple-raisin-salad', 'borodinsky-cream-cheese-radish', 'fried-adygei-tomato', 'orange-yogurt-almond', 'skyr-pomegranate-seeds', 'herring-borodinsky', 'cucumber-tuna-boats', 'mushroom-walnut-pate']

it('каждая карточка вкуса показывает фото блюда, а блюдо без фото — значок', { timeout: 90000 }, () => {
  render(<MealPlan onClose={vi.fn()} />)
  for (let i = 0; i < 12 && !screen.queryByText('Что тебе нравится?'); i++) next()
  fireEvent.click(screen.getByRole('button', { name: 'Все блюда списком' }))
  for (const recipe of RECIPES) {
    const image = screen.getByRole('img', { name: `Пример блюда: ${recipe.name}` })
    const photo = RECIPE_PHOTOS.has(recipe.id)
    expect(photo, recipe.id).toBe(!PHOTO_WANTED.includes(recipe.id)) // every dish has its photo, but the ones being shot
    expect(existsSync(`public/images/recipes/${recipe.id}.jpg`)).toBe(photo)
    if (photo) expect(image.getAttribute('src')).toBe(`/images/recipes/${recipe.id}.jpg`)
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
  fireEvent.change(screen.getByLabelText('Другая аллергия'), { target: { value: 'казеин' } })
  fireEvent.click(screen.getByRole('button', { name: 'Посмотреть ответы' }))
  expect(screen.getByRole('alert').textContent).toMatch(/казеин/)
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
  expect(screen.getByRole('status').textContent).toMatch(/Норма белка есть|Хватит на любое меню/)
  fireEvent.change(screen.getByRole('slider', { name: 'Желаемый бюджет' }), { target: { value: '300' } })
  expect(screen.getByRole('status').textContent).toMatch(/Дешевле ≈ .* не собрать/)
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
  const titles = [...basket.querySelectorAll('section h3')].map(h => h.textContent)
  expect(titles.indexOf('Овощи')).toBeLessThan(titles.indexOf('Молочные продукты'))
  const box = within(basket).getAllByRole('checkbox')[0]
  fireEvent.click(box)
  expect(screen.getByText(/Докупить ≈ .* ₽: часть продуктов есть дома/)).toBeTruthy()
  expect(basket.textContent).toMatch(/1 дома/)
  fireEvent.click(box)
  expect(screen.queryByText(/Докупить ≈/)).toBeNull()
  localStorage.clear()
})

it('дни тренировок из профиля помечены, порции на них больше', () => {
  render(<MealPlan onClose={vi.fn()} profile={{ sex: 'male', birth_year: 1995, height_cm: 180, weight_kg: 80, activity: 'moderate', goal: 'maintenance', training_days: [0, 2, 4] }} />)
  build()
  expect(screen.getByText(/В дни тренировок порции на 10% больше/)).toBeTruthy()
  expect(screen.getAllByText(/· тренировка/)).toHaveLength(3)
})

it('берёт базовую норму профиля, даже когда сегодня тренировочный день', () => {
  render(<MealPlan onClose={vi.fn()} profile={{ sex: 'male', birth_year: 1995, height_cm: 180, weight_kg: 80, activity: 'moderate', goal: 'maintenance', training_days: [0, 2, 4],
    targets: { calories: 2440, protein: 130, fat: 70, carbs: 300 }, targets_base: { calories: 2200, protein: 130, fat: 70, carbs: 240 } }} />)
  build()
  expect(screen.getByText('Ориентир — 2200 ккал в день')).toBeTruthy()
})

it('рассчитывает базовую норму, если сервер прислал только сегодняшнюю', () => {
  const profile: ProfileData = { sex: 'male', birth_year: 1995, height_cm: 180, weight_kg: 80, activity: 'moderate', goal: 'maintenance', training_days: [0, 2, 4],
    targets: { calories: 2440, protein: 130, fat: 70, carbs: 300 } }
  render(<MealPlan onClose={vi.fn()} profile={profile} />)
  build()
  expect(screen.getByText(`Ориентир — ${calculateTargets(profile).calories} ккал в день`)).toBeTruthy()
})

it('показывает уменьшенную прибавку при шести тренировках в неделю', () => {
  render(<MealPlan onClose={vi.fn()} profile={{ sex: 'male', birth_year: 1995, height_cm: 180, weight_kg: 80, activity: 'moderate', goal: 'maintenance', training_days: [0, 1, 2, 3, 4, 5] }} />)
  build()
  expect(screen.getByText(/В дни тренировок порции на 2% больше/)).toBeTruthy()
})

it('следующий рацион берёт норму, обновлённую по весу', async () => {
  const saved = { input: { days: 1, calories: 2400, allergies: '', disliked: '', liked: '', macros: { protein_g: 150, fat_g: 80, carbs_g: 270 } }, plan: null as unknown }
  saved.plan = (await import('./mealPrototype')).createMealPlan(saved.input)
  vi.mocked(api).mockImplementation(async (url) => url === '/api/meal-plan' ? saved : null)
  render(<MealPlan onClose={vi.fn()} canEdit renew profile={{ sex: 'male', birth_year: 1995, height_cm: 180, weight_kg: 80, activity: 'moderate', goal: 'weight_loss',
    targets: { calories: 2440, protein: 150, fat: 70, carbs: 300 }, targets_base: { calories: 2200, protein: 150, fat: 70, carbs: 240 } }} />)
  expect(await screen.findByText(/Норма обновилась по твоему весу: 2400 → 2200 ккал/)).toBeTruthy()
  expect(screen.getByText('Ориентир — 2200 ккал в день')).toBeTruthy()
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
    expect(cooking.textContent).toMatch(/в контейнер/)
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
  expect(screen.getByText(/по ценам «ВкусВилла»/)).toBeTruthy()
  expect(screen.getByRole('status').textContent).not.toBe(before)
  build()
  expect(screen.getByText(/по сайту сети «ВкусВилл».*остальные — средние по рынку/)).toBeTruthy()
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
