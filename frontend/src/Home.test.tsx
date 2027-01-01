import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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
  expect(screen.getByRole('button', { name: 'Некс: открыть ударный режим' })).toBeTruthy()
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
  fireEvent.click(ring)
  expect(screen.getByText('План дня')).toBeTruthy()
  expect(screen.getByText(/Ещё 800 ккал/)).toBeTruthy()
  expect(screen.getByText(/Ещё 0,5 л, это около 2 порц/)).toBeTruthy()
})

test('the day ring counts habits and a workout done today, and shows its parts on tap', () => {
  const now = new Date().toISOString()
  render(<Home name="Тест" level={1} streak={0} targets={{ calories: 2000, protein: 100, fat: 70, carbs: 200 }}
    day={{ date: '', items: [], totals: { kcal: 2700, protein_g: 0, fat_g: 0, carbs_g: 0 } }} habitsDone={[4, 4]} onHabits={vi.fn()}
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
  expect(within(summary).queryByText('60 / 100 г')).toBeNull()
  expect(within(summary).getByText('Тренировки')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Некс: открыть ударный режим' }))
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


test('daily menu opens nutrition and water controls and keeps quick water logging', () => {
  const nutrition = vi.fn(), water = vi.fn()
  render(<Home name="Тест" level={1} streak={0} day={{ date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }} logs={[]} water={{ ml: 0, goal_ml: 2000 }} aiEnabled={false} canEdit onFood={vi.fn()} onNutrition={nutrition} onWorkouts={vi.fn()} onWater={water} />)
  fireEvent.click(screen.getByRole('button', { name: 'Питание: подробнее' }))
  expect(screen.queryByRole('button', { name: 'Белок: подробнее' })).toBeNull()
  expect(nutrition).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Добавить воды, 250 мл' }))
  expect(water).toHaveBeenCalledWith(250)
  fireEvent.click(screen.getByRole('button', { name: 'Вода: подробнее' }))
  expect(screen.getByRole('button', { name: 'Свой объём' })).toBeTruthy()
})


test.each([[1, '1 день'], [2, '2 дня'], [11, '11 дней'], [21, '21 день']] as const)('streak bubble uses the correct word for %s', (streak, text) => {
  render(<Home name="Тест" level={1} streak={streak} day={{ date: '', items: [], totals: { kcal: 800, protein_g: 0, fat_g: 0, carbs_g: 0 } }}
    logs={[]} water={{ ml: 500, goal_ml: 2000 }} aiEnabled={false} canEdit onFood={vi.fn()} onNutrition={vi.fn()} onWorkouts={vi.fn()} onWater={vi.fn()} />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`Уже ${text} в ударном режиме`)
  expect(screen.queryByText(/Хороший старт/)).toBeNull()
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

test('the permanent streak bubble and Nex open streak details without a tap animation', () => {
  vi.useFakeTimers()
  render(<Home name="Тест" level={1} streak={2} day={{ date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }}
    logs={[]} water={{ ml: 0, goal_ml: 2000 }} aiEnabled={false} canEdit onFood={vi.fn()} onNutrition={vi.fn()} onWorkouts={vi.fn()} onWater={vi.fn()} />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Уже 2 дня в ударном режиме')
  act(() => vi.advanceTimersByTime(15000))
  const bubble = screen.getByRole('button', { name: /Уже 2 дня/ })
  expect(bubble.querySelector('.nex-speech-outline')).toBeTruthy()
  const nex = screen.getByRole('button', { name: 'Некс: открыть ударный режим' })
  fireEvent.click(nex)
  expect(nex.querySelector('.mascot-tap-glow')).toBeNull()
  expect(screen.getByText('Серия дней')).toBeTruthy()
})

test.each([0, 3])('Открывает страницу привычек при количестве %i', total => {
  const onHabits = vi.fn()
  render(<Home name="Тест" level={1} streak={0}
    day={{ date: '', items: [], totals: { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0 } }}
    logs={[]} water={{ ml: 0, goal_ml: 2000 }} aiEnabled={false} canEdit
    onFood={vi.fn()} onNutrition={vi.fn()} onWorkouts={vi.fn()} onWater={vi.fn()}
    habitsDone={[0, total]} onHabits={onHabits} />)
  const menu = within(screen.getByRole('region', { name: 'Прогресс дня' }))
  fireEvent.click(menu.getByRole('button', { name: 'Привычки: подробнее' }))
  expect(onHabits).toHaveBeenCalledOnce()
})

test('NEXT sleeps at 23:00, changes the message overnight, then wakes without reloading',()=>{
 vi.useFakeTimers()
 vi.setSystemTime(new Date(2026,11,23,22,59,45))
 render(<Home name="Тест" level={1} streak={3} day={{date:'',items:[],totals:{kcal:800,protein_g:0,fat_g:0,carbs_g:0}}} logs={[]} water={{ml:500,goal_ml:2000}} aiEnabled={false} canEdit onFood={vi.fn()} onNutrition={vi.fn()} onWorkouts={vi.fn()} onWater={vi.fn()} />)
 expect(screen.getByRole('heading',{level:1}).textContent).toBe('Уже 3 дня в ударном режиме')
 act(()=>vi.advanceTimersByTime(15000))
 expect(screen.getByRole('heading',{level:1}).textContent).toBe('Завтра продолжим ударную серию')
 // The real still loads before the sleeping layers are mounted; jsdom does not load image files.
 const restingStill=screen.getByRole('img',{name:'Некс'})
 expect(restingStill.getAttribute('src')).toContain('/rest-still.webp')
 fireEvent.load(restingStill)
 expect(screen.getByRole('img',{name:'Некс'}).className).toBe('nex-nap')
 vi.setSystemTime(new Date(2026,11,24,2,0))
 act(()=>document.dispatchEvent(new Event('visibilitychange')))
 expect(screen.getByRole('heading',{level:1}).textContent).toBe('Утром продолжим ударную серию')
 vi.setSystemTime(new Date(2026,11,24,6,0))
 act(()=>window.dispatchEvent(new Event('focus')))
 expect(screen.getByRole('heading',{level:1}).textContent).toBe('Уже 3 дня в ударном режиме')
 expect(screen.getByRole('img',{name:'Некс'}).className).not.toBe('nex-nap')
})

test('first steps have a compact icon inside daily progress and retain the real action callbacks',()=>{
  const waterAction=vi.fn(), other=vi.fn()
  const props={name:'Тест',level:1,streak:0,day:{date:'',items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},logs:[],water:{ml:0,goal_ml:2000},aiEnabled:false,canEdit:true,onFood:other,onNutrition:other,onWorkouts:other,onWater:other}
  const steps=[{key:'water',title:'Отметь стакан воды',hint:'Нажми — добавим 250 мл',done:false,action:waterAction},{key:'meal',title:'Запиши первый приём пищи',hint:'Поиск',done:true,action:other}]
  const {rerender}=render(<Home {...props} firstSteps={steps}/>)
  const region=screen.getByRole('region',{name:'Прогресс дня'})
  const trigger=within(region).getByRole('button',{name:'Первые шаги: 1 из 2'})
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(trigger.textContent).toBe('Первые шаги')
  expect(trigger.querySelectorAll('.first-steps-segments i')).toHaveLength(2)
  expect(trigger.querySelectorAll('.first-steps-segments i.is-done')).toHaveLength(1)
  expect(screen.queryByRole('button',{name:'Отметь стакан воды'})).toBeNull()
  fireEvent.click(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  const action=within(region).getByRole('button',{name:'Отметь стакан воды'})
  fireEvent.click(action)
  expect(waterAction).toHaveBeenCalledTimes(1)
  expect((within(region).getByRole('button',{name:'Запиши первый приём пищи — сделано'}) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(trigger)
  expect(screen.queryByRole('button',{name:'Отметь стакан воды'})).toBeNull()
  rerender(<Home {...props} firstSteps={steps.map(s=>({...s,done:true}))}/>)
  expect(within(region).queryByRole('button',{name:/Первые шаги:/})).toBeNull()
  expect(within(region).getByRole('heading',{name:'Прогресс дня'})).toBeTruthy()
})
