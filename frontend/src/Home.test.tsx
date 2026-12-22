import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Home from './Home'
import FirstSteps from './FirstSteps'

// The main daily menu stays visible at any time of day.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 10, 19, 13, 0)) })
afterEach(() => { cleanup(); vi.useRealTimers() })
test('summarizes food and training with direct actions', () => {
  const onFood = vi.fn(), onNutrition = vi.fn(), onWorkouts = vi.fn()
  render(<Home name="Тест" level={1} streak={0} targets={{ calories: 2000, protein: 100, fat: 70, carbs: 200 }}
    day={{ date: '', items: [], totals: { kcal: 800, protein_g: 30, fat_g: 20, carbs_g: 40 } }}
    logs={[]} water={{ ml: 250, goal_ml: 2000 }} aiEnabled={false} canEdit
    onFood={onFood} onNutrition={onNutrition} onWorkouts={onWorkouts} onWater={() => {}} />)
  expect(screen.getByRole('region', { name: 'Прогресс дня' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Добавить еду/ })).toBeNull()
  expect(screen.getByRole('img', { name: 'Некс' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Некс: подмигнуть' }))
  const mascot = screen.getByRole('button', { name: 'Некс: подмигнуть' })
  const pulse = mascot.querySelector('.mascot-tap-glow')
  const wink = mascot.querySelector('img')
  expect(pulse).toBeTruthy()
  expect(wink?.getAttribute('src')).toBe('/images/mascot/nex-encouraging.png')
  fireEvent.click(mascot)
  expect(mascot.querySelector('img')?.getAttribute('src')).toBe('/images/mascot/nex-encouraging.png')
  expect(mascot.querySelector('.mascot-tap-glow')).not.toBe(pulse) // every tap replays the effect
  fireEvent.click(mascot)
  const nutrition = screen.getByRole('button', { name: /Питание/ })
  expect(nutrition.textContent).toContain('800')
  expect(screen.getByRole('button', { name: 'Тренировки: подробнее' })).toBeTruthy()
  expect(screen.queryByText('Белки')).toBeNull()
  fireEvent.click(nutrition)
  expect(onNutrition).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Тренировки: подробнее' }))
  expect(onWorkouts).toHaveBeenCalledOnce()
  expect(screen.queryByText('Неделя')).toBeNull() // moved to Прогресс
})


test('shows the average of nutrition and water progress', () => {
  render(<Home name="Тест" level={1} streak={0} targets={{ calories: 2000, protein: 100, fat: 70, carbs: 200 }} day={{date:'2026-11-05', meals: [], totals:{kcal:1000, protein_g:0, fat_g:0, carbs_g:0}} as never} logs={[]} water={{ml:500,goal_ml:1000}} aiEnabled={false} canEdit onFood={() => {}} onNutrition={() => {}} onWorkouts={() => {}} onWater={() => {}} />)
  const ring = screen.getByRole('button', { name: /Прогресс дня: 50%/ })
  fireEvent.click(ring) // Nex says what is left: food to 90% of 2000, half a litre of water
  expect(screen.getByRole('status', { name: 'Реплика маскота' }).textContent).toContain('До 100%: ещё 800 ккал, ещё 0,5 л воды.')
  fireEvent.click(ring)
  expect(screen.queryByText(/До 100%/)).toBeNull()
})

test('the day ring counts habits and a workout done today, and shows its parts on tap', () => {
  const now = new Date().toISOString()
  render(<Home name="Тест" level={1} streak={0} targets={{ calories: 2000, protein: 100, fat: 70, carbs: 200 }}
    day={{ date: '', items: [], totals: { kcal: 2700, protein_g: 0, fat_g: 0, carbs_g: 0 } }} habitsDone={[4, 4]}
    logs={[{ id: 1, title: 'Т', program_day_id: null, started_at: now, completed_at: now, sets: 9 }]}
    water={{ ml: 2600, goal_ml: 2500 }} aiEnabled={false} canEdit onFood={() => {}} onNutrition={() => {}} onWorkouts={() => {}} onWater={() => {}} />)
  // food 135% of the norm → 75%; water, habits, workout 100% → (75 + 300) / 4 = 94%
  expect(screen.getByRole('button', { name: /Прогресс дня: 94%/ })).toBeTruthy()
  const summary = screen.getByRole('region', { name: 'Прогресс дня' })
  expect(within(summary).getByText('4 / 4')).toBeTruthy()
  expect(within(summary).getByText('Выполнено')).toBeTruthy()
  expect(within(summary).getByText('Привычки')).toBeTruthy()
  // over the norm the food bar stays full and turns orange, not empty as if nothing was logged
  const food = within(summary).getByText('Питание').closest('.day-menu-row')!
  expect(food.classList.contains('is-over')).toBe(true)
  expect((food.querySelector('.day-menu-track i') as HTMLElement).style.width).toBe('100%')
})

test('shows the x2 XP booster after a duel win', () => {
  render(<Home name="Тест" level={3} boostUntil="2030-01-01T10:00:00Z" streak={0} targets={{ calories: 2000, protein: 100, fat: 70, carbs: 250 }}
    day={{ date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }}
    logs={[]} water={{ ml: 0, goal_ml: 2000 }} aiEnabled={false} canEdit={false}
    onFood={() => {}} onNutrition={() => {}} onWorkouts={() => {}} onWater={() => {}} />)
  expect(screen.getByText(/бустер за победу в дуэли/)).toBeTruthy()
})

test('first steps: shows progress, runs a step, collapses to a bar and reopens', () => {
  const water = vi.fn()
  const steps = [
    { key: 'meal', title: 'Запиши, что съел', hint: '', done: true, action: vi.fn() },
    { key: 'water', title: 'Отметь стакан воды', hint: 'Нажми — добавим 250 мл', done: false, action: water },
    { key: 'program', title: 'Выбери программу', hint: '', done: false, action: vi.fn() },
  ]
  render(<FirstSteps steps={steps} />)
  fireEvent.click(screen.getByRole('button', { name: 'Первые шаги: 1 из 3. Открыть' })) // after the first step it starts as the bar
  expect(screen.getByText('1 из 3')).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Запиши, что съел — сделано' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Отметь стакан воды' }))
  expect(water).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть' }))
  expect(screen.queryByLabelText('Первые шаги')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Первые шаги: 1 из 3. Открыть' })) // the bar brings it back
  expect(screen.getByLabelText('Первые шаги')).toBeTruthy()
  localStorage.clear()
})

test('first steps fold into the bar by themselves after the first step', () => {
  localStorage.clear()
  render(<FirstSteps steps={[{ key: 'a', title: 'A', hint: '', done: true, action: () => {} }, { key: 'b', title: 'Б', hint: '', done: false, action: () => {} }]} />)
  expect(screen.queryByLabelText('Первые шаги')).toBeNull()
  expect(screen.getByRole('button', { name: 'Первые шаги: 1 из 2. Открыть' })).toBeTruthy()
})

test('first steps disappear when everything is done', () => {
  render(<FirstSteps steps={[{ key: 'a', title: 'A', hint: '', done: true, action: () => {} }]} />)
  expect(screen.queryByLabelText('Первые шаги')).toBeNull()
})

test('offers to repeat yesterday\'s meal in one tap', () => {
  const run = vi.fn()
  render(<Home name="Тест" level={1} streak={0} day={{ date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }}
    logs={[]} water={{ ml: 0, goal_ml: 2000 }} aiEnabled={false} canEdit
    onFood={() => {}} onNutrition={() => {}} onWorkouts={() => {}} onWater={() => {}}
    repeat={{ title: 'Повторить вчерашний завтрак', kcal: 420, run }} />)
  fireEvent.click(screen.getByRole('button', { name: 'Дополнительные действия' }))
  fireEvent.click(screen.getByRole('button', { name: /повторить вчерашний завтрак/ }))
  expect(run).toHaveBeenCalled()
})


test('the daily menu stays open after tapping the mascot in the evening', () => {
  vi.setSystemTime(new Date(2026, 10, 19, 21, 0))
  render(<Home name="Тест" level={1} streak={0} targets={{ calories: 2000, protein: 100, fat: 70, carbs: 200 }}
    day={{ date: '', items: [], totals: { kcal: 1500, protein_g: 60, fat_g: 0, carbs_g: 0 } }}
    logs={[]} water={{ ml: 2000, goal_ml: 2000 }} aiEnabled={false} canEdit onFood={() => {}} onNutrition={() => {}} onWorkouts={() => {}} onWater={() => {}} />)
  const summary = screen.getByRole('region', { name: 'Прогресс дня' })
  expect(within(summary).getByText('60 / 100 г')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Некс: подмигнуть' }))
  expect(screen.getByRole('region', { name: 'Прогресс дня' })).toBe(summary)
})

test('on a day off from the questionnaire the workout row says rest and when the next one is', () => {
  // 19.11.2026 is a Thursday; training on Mon, Wed, Fri
  const program = { id: 1, name: 'П', level: 'beginner', goal: '', days_per_week: 3, description: null,
    days: [{ id: 5, day_name: 'День 1', day_order: 1, exercises: [] }] }
  render(<Home name="Тест" level={1} streak={0} targets={{ calories: 2000, protein: 100, fat: 70, carbs: 200 }}
    day={{ date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }} program={program} trainingDays={[0, 2, 4]}
    logs={[]} water={{ ml: 0, goal_ml: 2000 }} aiEnabled={false} canEdit onFood={() => {}} onNutrition={() => {}} onWorkouts={() => {}} onWater={() => {}} />)
  expect(screen.getByText('День отдыха')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Тренировки: подробнее' })).toBeTruthy()
})


test('daily menu opens nutrition, protein and water controls and keeps quick water logging', () => {
  const nutrition = vi.fn(), water = vi.fn()
  render(<Home name="Тест" level={1} streak={0} day={{ date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }} logs={[]} water={{ ml: 0, goal_ml: 2000 }} aiEnabled={false} canEdit onFood={vi.fn()} onNutrition={nutrition} onWorkouts={vi.fn()} onWater={water} />)
  fireEvent.click(screen.getByRole('button', { name: 'Питание: подробнее' }))
  fireEvent.click(screen.getByRole('button', { name: 'Белок: подробнее' }))
  expect(nutrition).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button', { name: 'Добавить воды, 250 мл' }))
  expect(water).toHaveBeenCalledWith(250)
  fireEvent.click(screen.getByRole('button', { name: 'Вода: подробнее' }))
  expect(screen.getByRole('button', { name: 'Свой объём' })).toBeTruthy()
})


test.each([
  [0, 'Начнём с малого. Я рядом.'],
  [10, 'Первый шаг уже сделан. Продолжим?'],
  [19, 'Первый шаг уже сделан. Продолжим?'],
  [20, 'Хороший старт! Двигаемся дальше.'],
  [49, 'Хороший старт! Двигаемся дальше.'],
  [50, 'Половина позади. Отличный темп!'],
  [79, 'Половина позади. Отличный темп!'],
  [80, 'Почти у цели. Ещё немного!'],
  [89, 'Почти у цели. Ещё немного!'],
  [90, 'Финиш рядом. Ты здорово идёшь!'],
  [99, 'Финиш рядом. Ты здорово идёшь!'],
  [100, 'Молодец! План дня выполнен.'],
])('mascot line follows daily progress, including threshold %s', (progress, text) => {
  // Keep both components at the same progress so this also verifies the daily score selection.
  const props = { name: 'Тест', level: 1, streak: 0, day: { date: '', items: [], totals: { kcal: progress * 20, protein_g: 0, fat_g: 0, carbs_g: 0 } },
    water: { ml: progress * 20, goal_ml: 2000 }, logs: [], aiEnabled: false, canEdit: true,
    onFood: vi.fn(), onNutrition: vi.fn(), onWorkouts: vi.fn(), onWater: vi.fn() }
  // Nutrition within 10% of its goal counts as complete; balance water for exact high thresholds.
  if (progress >= 90 && progress < 100) {
    props.day.totals.kcal = 2000
    props.water.ml = (progress * 2 - 100) * 20
  }
  render(<Home {...props} />)
  const speech = screen.getByRole('status', { name: 'Реплика маскота' })
  expect(speech.textContent).toBe(text)
  const bubble = speech.querySelector('p')
  fireEvent.click(screen.getByRole('button', { name: 'Некс: подмигнуть' }))
  expect(speech.querySelector('p')).not.toBe(bubble)
  expect(speech.textContent).toBe(text)
})


test('quick food plus opens product search and water button has no visible unit', () => {
  const food = vi.fn()
  const props = { name: 'Тест', level: 1, streak: 0, day: { date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }, logs: [], water: { ml: 0, goal_ml: 2000 }, aiEnabled: true,
    onFood: food, onNutrition: vi.fn(), onWorkouts: vi.fn(), onWater: vi.fn() }
  const view = render(<Home {...props} canEdit />)
  fireEvent.click(screen.getByRole('button', { name: 'Добавить продукты' }))
  expect(food).toHaveBeenCalledWith('search')
  expect(screen.getByRole('button', { name: 'Добавить воды, 250 мл' }).textContent).toBe('+250')
  view.rerender(<Home {...props} canEdit={false} />)
  expect(screen.queryByRole('button', { name: 'Добавить продукты' })).toBeNull()
})

test('a rotating rest day overrides yesterday’s questionnaire weekdays on Home', () => {
  vi.setSystemTime(new Date(2026,11,22,10,0))
  const program = {id:1,name:'QA',level:'beginner',goal:'nextly_adaptive_v1',days_per_week:2,description:null,
    days:[{id:5,day_name:'День A',day_order:1,exercises:[]}],
    cycle:{weeks:4,completed_rounds:0,next_day_id:5},
    schedule:{kind:'2_2' as const,anchor:'2026-12-21',next_date:'2026-12-25'}}
  render(<Home name="Тест" level={1} streak={0} targets={{calories:2000,protein:100,fat:70,carbs:200}}
    day={{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}}} program={program} trainingDays={[1,3]}
    logs={[]} water={{ml:0,goal_ml:2000}} aiEnabled={false} canEdit onFood={()=>{}} onNutrition={()=>{}} onWorkouts={()=>{}} onWater={()=>{}}/>)
  expect(screen.getByText('День отдыха')).toBeTruthy()
})
