import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { api } from './telegram'
import type { Program } from './types'
import Workouts from './Workouts'
import Teams from './Teams'
import { trainingToday } from './trainingToday'
import * as device from './device'
import * as feedback from './haptics'

vi.mock('./trainingToday', () => ({ trainingToday: vi.fn(async () => null) }))

vi.mock('./telegram', () => ({ api: vi.fn(), postJson: (b: unknown) => ({ method: 'POST', body: JSON.stringify(b) }), tg: undefined, tgUser: {id:802} }))
const apiMock = vi.mocked(api)
beforeEach(() => { apiMock.mockReset(); apiMock.mockResolvedValue(null); localStorage.removeItem('setly-active-workout:802') })
afterEach(cleanup)

const program: Program = { id: 1, name: 'PPL', goal: 'Масса', level: 'intermediate', days_per_week: 3, description: null,
  days: [{ id: 11, day_name: 'Push', day_order: 1, exercises: [{ exercise_id: 7, name: 'Жим штанги лежа', sets: 2, reps: '6-8', rest_seconds: 0, notes: null }] }] }

test('an exercise is swapped for today when the rack is taken; its sets go to the new one', async () => {
  apiMock.mockImplementation(async (url: string) =>
    url.startsWith('/api/exercises/last') ? (url.endsWith('=8') ? { 8: { date: '2026-11-20', sets: [{ reps: 10, weight_kg: 24, duration_seconds: null }], effort: null, history: [] } } : {})
      : url === '/api/exercises/7/alternatives' ? [{ id: 8, name: 'Жим гантелей лежа', equipment: ['Гантели', 'Скамья'] }]
      : url === '/api/workout-logs' ? { id: 99 } : url.endsWith('/sets') ? { id: 1, record: null } : null)
  render(<Workouts programs={[program]} logs={[]} programId={1} onSelectProgram={() => {}} canEdit onChanged={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Начать тренировку' }))
  fireEvent.click(screen.getByRole('button', { name: 'Заменить упражнение Жим штанги лежа' }))
  fireEvent.click(screen.getByRole('button', { name: 'Заменить упражнение' }))
  fireEvent.click(await screen.findByRole('button', { name: /Жим гантелей лежа/ }))
  expect(screen.getByText('На сегодня вместо «Жим штанги лежа»')).toBeTruthy()
  // The previous result remains visible, but incomplete history cannot prefill a new prescription.
  await waitFor(() => expect(apiMock.mock.calls.some(([u]) => u.startsWith('/api/exercises/last') && u.endsWith('=8'))).toBe(true))
  const newWeight=screen.getByLabelText('Жим гантелей лежа, подход 1, вес') as HTMLInputElement
  expect(newWeight.value).toBe('')
  fireEvent.change(newWeight,{target:{value:'24'}})
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить подход 1' }))
  await waitFor(() => expect(apiMock.mock.calls.some(([u]) => u === '/api/workout-logs/99/sets')).toBe(true))
  const body = JSON.parse(apiMock.mock.calls.find(([u]) => u === '/api/workout-logs/99/sets')![1]!.body as string)
  expect(body.exercise_id).toBe(8)
  expect(screen.queryByRole('button', { name: 'Заменить упражнение' })).toBeNull() // after a set: no more swapping
})

test('readiness warns when the next workout hits a tired muscle; the CSV import reports what came over', async () => {
  apiMock.mockImplementation(async (url: string) =>
    url === '/api/muscles/readiness' ? { muscles: { chest: { ready: 0.3, hours_left: 33, sets: 9 } } }
      : url === '/api/import/workouts' ? { workouts: 12, sets: 140, skipped_workouts: 0, matched: 9, new_exercises: ['Zottman Curl'] } : null)
  const onChanged = vi.fn()
  render(<Workouts programs={[program]} logs={[]} programId={1} onSelectProgram={() => {}} canEdit onChanged={onChanged} />)
  const coach = screen.getByRole('button', { name: 'Меню тренера' })
  fireEvent.click(coach)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('heading',{name:'Твой тренер'})).toBeTruthy()
  expect(screen.getByRole('heading',{name:'Техника и прогресс'})).toBeTruthy()
  expect(screen.queryByText('Следующая тренировка')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Назад'}))
  expect(screen.queryByRole('heading', { name: 'Техника и прогресс' })).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Меню тренера'}))
  fireEvent.click(screen.getByRole('button', { name: 'Готовность мышц' }))
  const card = await screen.findByRole('region', { name: 'Готовность мышц' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(await within(card).findByText('≈ 24–36 ч')).toBeTruthy()
  expect(card.textContent).toMatch(/В следующей тренировке: грудь/)
  expect(card.textContent).not.toContain('30%')
  expect(screen.getByRole('heading',{name:'Как восстановиться'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Назад к тренеру' }))
  expect(screen.getByRole('heading',{name:'Твой тренер'})).toBeTruthy()
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  fireEvent.click(screen.getByRole('button', { name: 'История тренировок' }))
  const input = screen.getByLabelText('CSV-файл с тренировками') as HTMLInputElement
  const file = new File(['Date;Exercise Name;Reps\n2026-10-01;Bench Press (Barbell);8\n'], 'strong.csv', { type: 'text/csv' })
  fireEvent.change(input, { target: { files: [file] } })
  expect(await screen.findByText(/Перенесли 12 трен., 140 подходов. Не нашли у нас и добавили как свои: Zottman Curl./)).toBeTruthy()
  expect(onChanged).toHaveBeenCalledWith(0)
  expect(JSON.parse(apiMock.mock.calls.find(([u]) => u === '/api/import/workouts')![1]!.body as string).csv).toMatch(/Bench Press/)
})

test('a team: goal, the weekly table, an invite to answer', async () => {
  const team = { id: 3, name: 'Утро', goal_kind: 'tonnage', goal: 5000, total: 3200, mine: true, invited: false,
    members: [{ id: 1, name: 'Боря', me: false, joined: true, workouts: 2, tonnage: 2000 }, { id: 2, name: 'Ты', me: true, joined: true, workouts: 1, tonnage: 1200 },
      { id: 4, name: 'Вера', me: false, joined: false, workouts: 0, tonnage: 0 }] }
  const invite = { ...team, id: 5, name: 'Вечер', invited: true, mine: false }
  apiMock.mockImplementation(async (url: string) => url === '/api/teams' ? [team, invite] : null)
  render(<Teams friends={[{ id: 1, name: 'Боря' }, { id: 4, name: 'Вера' }, { id: 6, name: 'Гена' }]} />)
  expect((await screen.findByRole('status')).textContent).toMatch(/3\s200 кг из 5\s000 кг/)
  const rows = screen.getAllByRole('row').map((r) => r.textContent)
  expect(rows[1]).toMatch(/Боря 🏆.*2.*2\s000 кг/)
  expect(screen.getByText('Ждём ответа: Вера')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Позвать друзей' }))
  fireEvent.click(screen.getByRole('button', { name: 'Гена' }))
  fireEvent.click(screen.getByRole('button', { name: 'Позвать' }))
  await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/api/teams/3/invite', expect.objectContaining({ body: JSON.stringify({ friend_ids: [6] }) })))
  fireEvent.click(screen.getByRole('button', { name: 'Вступить' }))
  await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/api/teams/5/join', { method: 'POST' }))
  fireEvent.click(screen.getByRole('button', { name: 'Изменить цель' }))
  fireEvent.change(screen.getByLabelText('Новая цель на неделю'), { target: { value: '8000' } })
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить цель' }))
  await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/api/teams/3/goal', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ goal_kind: 'tonnage', goal: 8000 }) })))
  fireEvent.click(screen.getByRole('button', { name: '+ Новая' }))
  fireEvent.change(screen.getByLabelText('Название команды'), { target: { value: 'Зал' } })
  fireEvent.click(within(screen.getByRole('group', { name: 'Цель на неделю' })).getByRole('button', { name: 'Тренировки' }))
  fireEvent.click(screen.getByRole('button', { name: 'Создать команду' }))
  await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/api/teams', expect.objectContaining({ body: JSON.stringify({ name: 'Зал', goal_kind: 'workouts', goal: 10, friend_ids: [] }) })))
})

test('effort is asked only after the workout, with warm-up, sleep and protein kept', async () => {
  vi.mocked(trainingToday).mockResolvedValue({ short_sleep: true, protein: 40, protein_target: 130 })
  apiMock.mockImplementation(async (url: string) =>
    url.startsWith('/api/exercises/last') ? { 7: { date: '2026-11-20', sets: [{ reps: 8, weight_kg: 80, duration_seconds: null }, { reps: 8, weight_kg: 80, duration_seconds: null }], effort: 'ok', history: [] } }
      : url === '/api/workout-logs' ? { id: 99 } : url.endsWith('/sets') ? { id: 5, record: null }
      : url.endsWith('/complete') ? { ok: true, xp_awarded: 0 } : { ok: true })
  render(<Workouts programs={[program]} logs={[]} programId={1} onSelectProgram={() => {}} canEdit onChanged={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Начать тренировку' }))
  expect(await screen.findByText(/спал меньше 6 часов — вес не подставляем автоматически/)).toBeTruthy()
  const weight=screen.getByLabelText('Жим штанги лежа, подход 1, вес') as HTMLInputElement
  expect(weight.value).toBe('')
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить подход 1' }))
  expect(await screen.findByText('Укажи фактический рабочий вес в кг, прежде чем сохранять подход')).toBeTruthy()
  expect(apiMock.mock.calls.some(([u])=>u.endsWith('/sets'))).toBe(false)
  fireEvent.change(weight,{target:{value:'80'}})
  expect(screen.getByText('Разминка перед рабочим весом: 40 кг × 8, 55 кг × 5, 67,5 кг × 2')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить подход 1' }))
  await screen.findByRole('group', { name: 'Управление отдыхом' })
  expect(screen.queryByRole('button', { name: 'Тяжело' })).toBeNull()
  expect(screen.queryByText('Оцени подход')).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: /1\. Жим штанги/ }))
  expect(screen.queryByRole('group', { name: 'Оцени тренировку' })).toBeNull()
  fireEvent.click(screen.getByLabelText('Меню тренировки'))
  fireEvent.click(screen.getByRole('button', { name: 'Завершить тренировку' }))
  fireEvent.click(screen.getByRole('button',{name:'Завершить'}))
  expect(await screen.findByText(/Белка сегодня 40 из 130 г — добери 90 г/)).toBeTruthy()
  const rating = screen.getByRole('group', { name: 'Оцени тренировку' })
  fireEvent.click(within(rating).getByRole('button', { name: 'Тяжело' }))
  await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/api/workout-logs/99/effort', expect.objectContaining({ body: JSON.stringify({ effort: 'hard' }) })))
  expect(apiMock.mock.calls.some(([url]) => /\/sets\/.*\/effort/.test(url))).toBe(false)

})


test('session menu groups actions and progress belongs to the current exercise', async () => {
  vi.spyOn(device, 'canFullscreen').mockReturnValue(true)
  const fullscreen = vi.spyOn(device, 'setFullscreen').mockImplementation(() => {})
  const minimize = vi.fn()
  const plan: Program = { ...program, days: [{ ...program.days[0], day_name: 'День 3: Всё тело', exercises: [
    { ...program.days[0].exercises[0], sets: 3, reps: '10', notes: 'Держи спину ровно' },
    { exercise_id: 8, name: 'Тяга', sets: 2, reps: '12', rest_seconds: 0, notes: null },
  ] }] }
  apiMock.mockImplementation(async url => url.startsWith('/api/exercises/last') ? {} : url === '/api/workout-logs' ? { id: 99 } : { id: 5 })
  const view = render(<Workouts programs={[plan]} logs={[]} programId={1} onSelectProgram={() => {}} canEdit onChanged={() => {}} onMinimize={minimize} />)
  fireEvent.click(screen.getByRole('button', { name: 'Начать тренировку' }))
  expect(screen.queryByRole('heading', { name: /День 3/ })).toBeNull()
  expect(screen.queryByText('Подсказка')).toBeNull()
  expect(screen.getByLabelText('Меню тренировки').closest('details')?.open).toBe(false)
  expect(screen.getByRole('group', { name: 'Подходы текущего упражнения: 0 из 3' })).toBeTruthy()
  expect(screen.getByRole('button', { name: /Отметить подход 1/ }).textContent).toBe('10 повторений✓')
  const menu = screen.getByLabelText('Меню тренировки')
  fireEvent.click(menu)
  fireEvent.click(screen.getByRole('button', { name: 'На весь экран' }))
  expect(fullscreen).toHaveBeenCalledWith(true)
  expect(menu.closest('details')?.open).toBe(false)
  expect(fullscreen).toHaveBeenCalledTimes(1)
  fireEvent.click(menu)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(menu.closest('details')?.open).toBe(false)
  fireEvent.click(menu)
  fireEvent.pointerDown(document.body)
  expect(menu.closest('details')?.open).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: /Отметить подход 1/ }))
  expect(await screen.findByRole('group', { name: 'Подходы текущего упражнения: 1 из 3' })).toBeTruthy()
  const elapsed = screen.getByRole('tablist', { name: 'Упражнения' }).nextElementSibling
  expect(elapsed?.textContent).toMatch(/^\d+:\d{2}$/)
  expect(elapsed?.nextElementSibling?.textContent).toBe('1 из 3')
  expect(screen.getByRole('timer').closest('.session-exercise-title')?.textContent).toContain('Отдых')
  expect(document.querySelector('.session-progress [role=timer]')).toBeNull()
  fireEvent.click(screen.getByRole('tab', { name: '2. Тяга' }))
  expect(screen.getByRole('group', { name: 'Подходы текущего упражнения: 0 из 2' })).toBeTruthy()
  fireEvent.click(screen.getByRole('tab', { name: '1. Жим штанги лежа' }))
  expect(screen.getByRole('group', { name: 'Подходы текущего упражнения: 1 из 3' })).toBeTruthy()
  fireEvent.click(menu)
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть' }))
  expect(minimize).toHaveBeenCalledOnce()
  view.unmount()
  vi.restoreAllMocks()
})

test('band assisted pull-ups record the band setup rather than kilograms', async () => {
  const assisted = { ...program, goal:'nextly_adaptive_v1', days:[{...program.days[0],exercises:[{
    ...program.days[0].exercises[0], name:'Подтягивания с резиновой петлёй', source_id:'Band_Assisted_Pull-Up'
  }]}] }
  apiMock.mockImplementation(async url => url.startsWith('/api/exercises/last') ? {} : url.endsWith('/feedback') ? []
    : url === '/api/workout-logs' ? {id:99} : url.endsWith('/sets') ? {id:2,record:null} : null)
  render(<Workouts programs={[assisted]} logs={[]} programId={1} onSelectProgram={() => {}} canEdit onChanged={() => {}} />)
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  const input=screen.getByLabelText(/подход 1, помощь резинки/)
  fireEvent.change(input,{target:{value:'зелёная, стопа'}})
  fireEvent.click(screen.getByRole('button',{name:'Сохранить подход 1'}))
  await waitFor(()=>expect(apiMock.mock.calls.some(([url])=>url==='/api/workout-logs/99/sets')).toBe(true))
  const body=JSON.parse(apiMock.mock.calls.find(([url])=>url==='/api/workout-logs/99/sets')![1]!.body as string)
  expect(body).toMatchObject({exercise_id:7,weight_kg:0,assistance:'зелёная, стопа'})
})

test('first unassisted pull-up is an explicit one-rep test, not prescribed automatically', async () => {
  const assisted = { ...program, goal:'nextly_adaptive_v1',
    strength_target:{exercise_id:18,weight_kg:0,reps:1,reached:false},
    days:[{...program.days[0],exercises:[{...program.days[0].exercises[0],
    name:'Подтягивания с резиновой петлёй', source_id:'Band_Assisted_Pull-Up'}]}] }
  apiMock.mockImplementation(async url => url.startsWith('/api/exercises/last') ? {} : url.endsWith('/feedback') ? []
    : url === '/api/workout-logs' ? {id:99} : url.endsWith('/sets') ? {id:2,record:null} : null)
  render(<Workouts programs={[assisted]} logs={[]} programId={1} onSelectProgram={() => {}} canEdit onChanged={() => {}} />)
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  fireEvent.click(screen.getByRole('button',{name:'Попробовать одно подтягивание без резинки'}))
  expect(screen.getByLabelText('Подтягивания, подход 1, повторы')).toHaveProperty('value','1')
  expect(screen.queryByLabelText('Подтягивания, подход 2, повторы')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Вернуться к резинке'}))
  expect(screen.getByLabelText(/подход 2, помощь резинки/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Попробовать одно подтягивание без резинки'}))
  fireEvent.click(screen.getByRole('button',{name:'Сохранить подход 1'}))
  await waitFor(()=>expect(apiMock.mock.calls.some(([url])=>url==='/api/workout-logs/99/sets')).toBe(true))
  const body=JSON.parse(apiMock.mock.calls.find(([url])=>url==='/api/workout-logs/99/sets')![1]!.body as string)
  expect(body).toMatchObject({exercise_id:18,reps:1,weight_kg:0})
  expect(body.assistance).toBeUndefined()
})

test('a retrospectively logged band set records assistance, not load', async () => {
  const {default:PastWorkout}=await import('./PastWorkout')
  const assisted={...program,days:[{...program.days[0],exercises:[{...program.days[0].exercises[0],
    name:'Подтягивания с резиновой петлёй',source_id:'Band_Assisted_Pull-Up'}]}]}
  apiMock.mockResolvedValue({xp_awarded:0,xp_note:null,tip:null})
  render(<PastWorkout program={assisted} dayId={11} onDone={()=>{}} onClose={()=>{}}/>)
  fireEvent.click(screen.getByRole('radio',{name:'Вчера'}))
  fireEvent.change(screen.getByLabelText('Начало'),{target:{value:'12:00'}})
  fireEvent.change(screen.getByLabelText('Минут'),{target:{value:'45'}})
  fireEvent.change(screen.getByLabelText(/подход 1: помощь резинки/),{target:{value:'синяя, колено'}})
  fireEvent.click(screen.getByRole('button',{name:/Сохранить ·/}))
  await waitFor(()=>expect(apiMock.mock.calls.some(([url])=>url==='/api/workout-logs/past')).toBe(true))
  const body=JSON.parse(apiMock.mock.calls.find(([url])=>url==='/api/workout-logs/past')![1]!.body as string)
  expect(body.sets[0]).toMatchObject({weight_kg:0,assistance:'синяя, колено'})
})

test('shifting the first day off updates dates without creating another program', async () => {
  const plan:Program = {...program,goal:'nextly_adaptive_v1',is_personal:true,
    cycle:{weeks:4,completed_rounds:1,next_day_id:11},
    days:[program.days[0],{...program.days[0],id:12,day_order:2,day_name:'B'}],
    schedule:{kind:'2_2',anchor:'2026-12-21',next_date:'2026-12-25'}}
  const saved={...plan,schedule:{kind:'2_2',anchor:'2026-12-26',next_date:'2026-12-26'}}
  apiMock.mockImplementation(async url=>url.endsWith('/schedule')?saved:[])
  const change=vi.fn()
  render(<Workouts programs={[plan]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}} onProgramsChange={change}/>)
  expect(screen.queryByLabelText('Первый выходной (новый график)')).toBeNull()
  expect(document.querySelector('.workout-feature')?.textContent).not.toContain('Изменить график')
  fireEvent.click(screen.getByRole('button',{name:'Изменить график'}))
  expect(screen.getByRole('dialog',{name:'График тренировок'})).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Первый выходной (новый график)'),{target:{value:'2026-12-26'}})
  fireEvent.click(screen.getByRole('button',{name:'Сохранить график'}))
  await waitFor(()=>expect(change).toHaveBeenCalledWith([saved]))
  const args=apiMock.mock.calls.find(([url])=>url.endsWith('/schedule'))!
  expect(args[1]?.method).toBe('PUT')
  expect(JSON.parse(args[1]!.body as string)).toEqual({kind:'2_2',anchor:'2026-12-26'})
})


test.each(['Подтягивания широким хватом', 'Подъём ног в висе', 'Отжимания от пола'])('bodyweight %s never exposes or sends a stale external load', async name => {
  const plan: Program = { ...program, days: [{ ...program.days[0], exercises: [{ exercise_id: 42, name, sets: 1, reps: '10', rest_seconds: 0, notes: null, planned_weights: [40] }] }] }
  apiMock.mockImplementation(async url => url.startsWith('/api/exercises/last') ? { 42: { date: '2026-11-20', sets: [{ reps: 10, weight_kg: 50, duration_seconds: null }] } }
    : url === '/api/workout-logs' ? { id: 99 } : { id: 5 })
  render(<Workouts programs={[plan]} logs={[]} programId={1} onSelectProgram={() => {}} canEdit onChanged={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Начать тренировку' }))
  const previous = await screen.findByRole('group',{name:'Прошлый результат'})
  fireEvent.click(within(previous).getByRole('button',{name:/Прошлый результат/}))
  expect(previous.textContent).not.toContain('50 кг')
  expect(screen.queryByLabelText(`${name}, подход 1, вес`)).toBeNull()
  expect(screen.queryByText(/сегодня попробуй.*кг/)).toBeNull()
  fireEvent.click(screen.getByText('Все подходы'))
  fireEvent.change(screen.getByLabelText(`${name}, подход 1, повторы`), { target: { value: '6' } })
  expect(screen.getByRole('button', { name: /Отметить подход/ }).textContent).not.toContain('кг')
  fireEvent.click(screen.getByRole('button', { name: /Отметить подход/ }))
  await waitFor(() => expect(apiMock.mock.calls.some(([u]) => u === '/api/workout-logs/99/sets')).toBe(true))
  const sent = JSON.parse(apiMock.mock.calls.find(([u]) => u.endsWith('/sets'))![1]!.body as string)
  expect(sent).toMatchObject({ reps: 6, weight_kg: 0 })
})

test('weighted pull-ups keep added kilograms and persist them', async () => {
  const name = 'Подтягивания с весом'
  const plan: Program = { ...program, days: [{ ...program.days[0], exercises: [{ exercise_id: 42, name, sets: 1, reps: '10', rest_seconds: 0, notes: null }] }] }
  apiMock.mockImplementation(async url => url.startsWith('/api/exercises/last') ? {} : url === '/api/workout-logs' ? { id: 99 } : { id: 5 })
  render(<Workouts programs={[plan]} logs={[]} programId={1} onSelectProgram={() => {}} canEdit onChanged={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Начать тренировку' }))
  fireEvent.click(screen.getByText('Все подходы'))
  expect(screen.getByText('Доп. вес')).toBeTruthy()
  fireEvent.change(screen.getByLabelText(`${name}, подход 1, вес`), { target: { value: '12,5' } })
  fireEvent.click(screen.getByRole('button', { name: /Отметить подход/ }))
  await waitFor(() => expect(apiMock.mock.calls.some(([u]) => u.endsWith('/sets'))).toBe(true))
  expect(JSON.parse(apiMock.mock.calls.find(([u]) => u.endsWith('/sets'))![1]!.body as string).weight_kg).toBe(12.5)
})


test('last planned set completes the workout once and opens the results automatically', async () => {
  const haptics=vi.spyOn(feedback,'haptic')
  const plan: Program = { ...program, days: [{ ...program.days[0], exercises: [
    { exercise_id: 7, name: 'Жим штанги лежа', sets: 1, reps: '10', rest_seconds: 60, notes: null },
    { exercise_id: 8, name: 'Подтягивания широким хватом', sets: 1, reps: '8', rest_seconds: 60, notes: null },
  ] }] }
  apiMock.mockImplementation(async url => url.startsWith('/api/exercises/last') ? {} : url === '/api/workout-logs' ? { id: 99 } : url.endsWith('/sets') ? { id: 5 } : url.endsWith('/complete') ? { xp_awarded: 0 } : null)
  render(<Workouts programs={[plan]} logs={[]} programId={1} onSelectProgram={() => {}} canEdit onChanged={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Начать тренировку' }))
  fireEvent.click(screen.getByRole('button', { name: /Отметить подход 1/ }))
  await screen.findByText('Упражнение 2 из 2')
  expect(apiMock.mock.calls.some(([u]) => u.endsWith('/complete'))).toBe(false)
  expect(screen.queryByText('Тренировка завершена')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Отметить подход 1/ }))
  expect(await screen.findByText('Тренировка завершена')).toBeTruthy()
  expect(screen.getByText('Выполнено 2 из 2 подходов')).toBeTruthy()
  expect(screen.getByRole('region',{name:'Итоги тренировки'}).querySelector('.workout-poster')?.classList.contains('workout-poster-enter')).toBe(true)
  expect(haptics.mock.calls.filter(([kind])=>kind==='success')).toHaveLength(1)
  haptics.mockRestore()
  expect(screen.getByRole('group', { name: 'Оцени тренировку' })).toBeTruthy()
  expect(apiMock.mock.calls.filter(([u]) => u.endsWith('/complete'))).toHaveLength(1)
  expect(localStorage.getItem('setly-active-workout:802')).toBeNull()
})

test('a skipped exercise: the last one done shows the finish button and the way back', async () => {
  const plan: Program = { ...program, days: [{ ...program.days[0], exercises: [
    { exercise_id: 7, name: 'Жим штанги лежа', sets: 1, reps: '10', rest_seconds: 0, notes: null },
    { exercise_id: 8, name: 'Подтягивания широким хватом', sets: 1, reps: '8', rest_seconds: 0, notes: null },
  ] }] }
  apiMock.mockImplementation(async url => url.startsWith('/api/exercises/last') ? {} : url === '/api/workout-logs' ? { id: 99 } : url.endsWith('/sets') ? { id: 5 } : url.endsWith('/complete') ? { xp_awarded: 0 } : null)
  render(<Workouts programs={[plan]} logs={[]} programId={1} onSelectProgram={() => {}} canEdit onChanged={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Начать тренировку' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Дальше →' }))
  fireEvent.click(screen.getByRole('button', { name: /Отметить подход 1/ }))
  const back=await screen.findByRole('button', { name: 'Вернуться к «Жим штанги лежа»' })
  expect(back.classList.contains('session-return')).toBe(true)
  expect(back.textContent).toContain('1 подход')
  fireEvent.click(back)
  expect(screen.queryByRole('button', {name:'Вернуться к «Жим штанги лежа»'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Дальше →'}))
  expect(screen.queryByText('Тренировка завершена')).toBeNull()
  fireEvent.click(screen.getByText('Завершить тренировку', { selector: '.btn' }))
  fireEvent.click(screen.getByRole('button',{name:'Завершить'}))
  expect(await screen.findByText('Тренировка завершена')).toBeTruthy()
  expect(apiMock.mock.calls.filter(([u]) => u.endsWith('/complete'))).toHaveLength(1)
})

test('change conditions from the current plan opens its own settings and cancellation keeps selection', async()=>{
  apiMock.mockImplementation(async url=>url==='/api/subscription'?{active:true,expires_at:null,checkout_available:false}:null)
  const selected={...program,goal:'nextly_adaptive_v1',is_personal:true,training_context:{origin:'verified_preview',request:{
    goal:'gain_muscle',priority:'bench',benchmarks:{bench:{reps:8,weight_kg:75}},equipment:['Штанга','Стойки','Скамья'],cycle_weeks:8,barbell_step_kg:2.5
  }}} as Program
  const select=vi.fn()
  render(<Workouts programs={[selected]} logs={[]} programId={1} onSelectProgram={select} canEdit onChanged={()=>{}}
    profile={{goal:'maintenance',equipment:['kettlebell'],experience:'advanced'} as any}/>)
  fireEvent.click(screen.getByRole('button',{name:'Меню тренера'}))
  fireEvent.click(screen.getByRole('button',{name:'Мои цели'}))
  expect(screen.getByRole('region',{name:'Текущие ответы'}).textContent).toContain('Набрать мышцы')
  fireEvent.click(screen.getByRole('button',{name:/Уточнить цели|Выбрать персональный путь/}))
  await screen.findByRole('radio',{name:'Поддерживать форму'})
  expect(screen.queryByRole('region',{name:'Подписка NEXTLY PRO'})).toBeNull()
  expect((screen.getByRole('radio',{name:'Набрать мышцы'}) as HTMLInputElement).checked).toBe(true)
  fireEvent.click(screen.getByRole('button',{name:'Далее'}))
  expect((screen.getByLabelText('Жим лёжа: текущий вес, кг') as HTMLInputElement).value).toBe('75')
  fireEvent.click(screen.getByRole('button',{name:'Далее'}))
  expect((screen.getByLabelText('Гиря') as HTMLInputElement).checked).toBe(false)
  fireEvent.click(screen.getByRole('button',{name:'Отменить изменения'}))
  fireEvent.click(screen.getByRole('button',{name:'Отмена'}))
  expect(screen.getByRole('heading',{name:'Твой тренер'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Назад'}))
  expect(screen.getByRole('button',{name:'Начать тренировку'})).toBeTruthy()
  expect(select).not.toHaveBeenCalled()
})

test('profile entry opens selected adaptive answers and only confirmation creates and activates a new plan',async()=>{
  const source={goal:'gain_muscle',priority:'none',benchmarks:{},equipment:['Гиря','Гири'],cycle_weeks:8}
  const selected={...program,goal:'nextly_adaptive_v1',is_personal:true,training_context:{origin:'verified_preview',request:source}} as Program
  const created={...selected,id:81,name:'Мой план · Поддерживать форму',training_context:{origin:'verified_preview',request:{...source,goal:'maintain'}}} as Program
  const result={goal_label:'Поддерживать форму',cycle_weeks:8,explanation:'План',training_request:{...source,goal:'maintain'},
    days:[{name:'День A',estimated_minutes:25,exercises:[{exercise_id:7,name:'Присед',sets:2,reps:'8',rest_seconds:120}]}]}
  apiMock.mockImplementation(async url => url==='/api/subscription'?{active:true,expires_at:null,checkout_available:false}:url==='/api/programs/generate/preview'?result:url==='/api/programs'?created:null)
  const select=vi.fn(), change=vi.fn(), close=vi.fn()
  render(<Workouts programs={[selected]} logs={[]} programId={1} onSelectProgram={select} canEdit onChanged={()=>{}}
    onProgramsChange={change} openAdaptiveOnEntry="profile" onAdaptiveEntryClose={close}
    profile={{goal:'maintenance',equipment:['kettlebell'],experience:'beginner'} as any}/>)
  expect(screen.getByRole('region',{name:'Текущие ответы'}).textContent).toContain('Набрать мышцы')
  fireEvent.click(screen.getByRole('button',{name:/Уточнить цели|Выбрать персональный путь/}))
  await screen.findByRole('radio',{name:'Поддерживать форму'})
  expect(screen.queryByRole('region',{name:'Подписка NEXTLY PRO'})).toBeNull()
  fireEvent.click(screen.getByRole('radio',{name:'Поддерживать форму'}))
  for(let i=0;i<7&&screen.queryByRole('button',{name:'Далее'});i++) fireEvent.click(screen.getByRole('button',{name:'Далее'}))
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByRole('heading',{name:'Твой план'})
  expect(select).not.toHaveBeenCalled()
  expect(apiMock.mock.calls.some(([url])=>url==='/api/programs')).toBe(false)
  fireEvent.click(screen.getByRole('button',{name:'Готово'}))
  await waitFor(()=>expect(select).toHaveBeenCalledWith(81,false))
  expect(change).toHaveBeenCalledWith([selected,created])
  expect(JSON.parse(apiMock.mock.calls.find(([url])=>url==='/api/programs')![1]!.body as string)).toMatchObject({activate:true,training_request:{goal:'maintain'}})
  expect(close).toHaveBeenCalledWith(false)
})

test('onboarding entry shows fresh questionnaire answers in the same summary instead of a stale active program',async()=>{
  apiMock.mockImplementation(async url=>url==='/api/subscription'?{active:true,expires_at:null,checkout_available:false}:null)
  const old={...program,goal:'nextly_adaptive_v1',is_personal:true,training_context:{origin:'verified_preview',request:{
    goal:'gain_muscle',priority:'none',equipment:['Штанга'],benchmarks:{},cycle_weeks:8}}} as Program
  const select=vi.fn(), close=vi.fn()
  render(<Workouts programs={[old]} logs={[]} programId={1} onSelectProgram={select} canEdit onChanged={()=>{}}
    openAdaptiveOnEntry="onboarding" onAdaptiveEntryClose={close}
    profile={{goal:'maintenance',equipment:['kettlebell'],training_days:[1,3],session_minutes:30,training_intake:{priority:'pushups',benchmarks:{pushups:{reps:5,mode:'wall'}}}} as any}/>)
  const answers=screen.getByRole('region',{name:'Текущие ответы'})
  expect(answers.textContent).toContain('Поддержать форму')
  expect(within(answers).getAllByLabelText('Учтено')).toHaveLength(4)
  expect(answers.textContent).toContain('Данные взяты из анкеты.')
  fireEvent.click(screen.getByRole('button',{name:/Уточнить цели|Выбрать персональный путь/}))
  await screen.findByRole('radio',{name:'Поддерживать форму'})
  expect(screen.queryByRole('region',{name:'Подписка NEXTLY PRO'})).toBeNull()
  expect(screen.getByRole('radio',{name:'Поддерживать форму'})).toHaveProperty('checked',true)
  fireEvent.click(screen.getByRole('button',{name:'Далее'}))
  expect((screen.getByLabelText('Силовой приоритет') as HTMLSelectElement).value).toBe('pushups')
  expect((screen.getByLabelText('Отжимания: текущие повторы') as HTMLInputElement).value).toBe('5')
  fireEvent.click(screen.getByRole('button',{name:'Отменить изменения'}))
  fireEvent.click(screen.getByRole('button',{name:'Отмена'}))
  expect(close).toHaveBeenCalledWith(false)
  expect(select).not.toHaveBeenCalled()
})

test('free user sees the personal path carousel, opens the full subscription and returns to the same summary', async()=>{
  apiMock.mockImplementation(async url=>url==='/api/subscription'?{active:false,expires_at:null,checkout_available:false}:null)
  const select=vi.fn()
  render(<Workouts programs={[program]} logs={[]} programId={1} onSelectProgram={select} canEdit onChanged={()=>{}}
    openAdaptiveOnEntry="profile" profile={{goal:'maintenance',equipment:['kettlebell'],experience:'beginner'} as any}/>)
  expect(screen.getByRole('region',{name:'Текущие ответы'})).toBeTruthy()
  const slides=screen.getByRole('region',{name:'Персональный путь'})
  expect(within(slides).getByRole('heading',{name:'План под твою цель'})).toBeTruthy()
  fireEvent.click(within(slides).getByRole('button',{name:'Прогрессия нагрузки'}))
  expect(within(slides).getByRole('heading',{name:'Прогрессия нагрузки'})).toBeTruthy()
  const panel=within(slides).getByRole('heading',{name:'Прогрессия нагрузки'}).closest('.intent-path-slide')!
  fireEvent.pointerDown(panel,{clientX:180,clientY:100,isPrimary:true})
  fireEvent.pointerUp(panel,{clientX:80,clientY:105,isPrimary:true})
  expect(within(slides).getByRole('heading',{name:'Адаптация программы'})).toBeTruthy()
  fireEvent.click(within(slides).getByRole('button',{name:'Прогрессия нагрузки'}))
  fireEvent.click(screen.getByRole('button',{name:'Выбрать персональный путь'}))
  expect(await screen.findByRole('region',{name:'Подписка NEXTLY PRO'})).toBeTruthy()
  expect(screen.queryByRole('radio',{name:'Поддерживать форму'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Назад к цели'}))
  expect(screen.getByRole('region',{name:'Текущие ответы'})).toBeTruthy()
  expect(screen.getByRole('heading',{name:'Прогрессия нагрузки'})).toBeTruthy()
  expect(select).not.toHaveBeenCalled()
  expect(apiMock.mock.calls.some(([url])=>url==='/api/programs/generate/preview')).toBe(false)
})

test('a failed subscription check keeps the goal overview and cannot enter paid editing', async()=>{
  apiMock.mockImplementation(async url=>{if(url==='/api/subscription')throw new Error('offline');return null})
  render(<Workouts programs={[program]} logs={[]} programId={1} onSelectProgram={vi.fn()} canEdit onChanged={()=>{}}
    openAdaptiveOnEntry="profile" profile={{goal:'maintenance',equipment:['kettlebell'],experience:'beginner'} as any}/>)
  fireEvent.click(screen.getByRole('button',{name:'Выбрать персональный путь'}))
  expect(await screen.findByRole('alert')).toHaveProperty('textContent','Не удалось проверить подписку. Проверь интернет и попробуй снова.')
  expect(screen.getByRole('region',{name:'Текущие ответы'})).toBeTruthy()
  expect(screen.queryByRole('radio',{name:'Поддерживать форму'})).toBeNull()
  expect(screen.queryByRole('region',{name:'Подписка NEXTLY PRO'})).toBeNull()
})

test('adaptive workout summary rates the actual last working set, not the whole workout', async () => {
  vi.mocked(trainingToday).mockResolvedValue(null)
  const plan:Program = {...program,goal:'nextly_adaptive_v1',is_personal:true,days:[{...program.days[0],exercises:[{...program.days[0].exercises[0],planned_weights:[80,80]}]}]}
  let id=70
  apiMock.mockImplementation(async (url:string) => url.startsWith('/api/exercises/last') ? {} : url.endsWith('/feedback') ? []
    : url==='/api/workout-logs' ? {id:99} : url.endsWith('/sets') ? {id:++id,record:null} : url.endsWith('/complete') ? {ok:true,xp_awarded:0} : {ok:true})
  render(<Workouts programs={[plan]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}} />)
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  fireEvent.click(screen.getByRole('button',{name:'Сохранить подход 1'}))
  await waitFor(()=>expect(apiMock.mock.calls.filter(([u])=>u.endsWith('/sets'))).toHaveLength(1))
  fireEvent.click(screen.getByRole('button',{name:'Сохранить подход 2'}))
  const rating=await screen.findByRole('group',{name:'Жим штанги лежа, подход 2: усилие'})
  fireEvent.click(within(rating).getByRole('button',{name:'Легко'}))
  await waitFor(()=>expect(apiMock).toHaveBeenCalledWith('/api/workout-logs/99/sets/72/effort',expect.objectContaining({body:JSON.stringify({effort:'easy'})})))
  expect(apiMock.mock.calls.some(([u])=>u==='/api/workout-logs/99/sets/71/effort')).toBe(false)
})

test('active PRO user opens the goal wizard straight from the program passport',async()=>{
 apiMock.mockImplementation(async url=>url==='/api/subscription'?{active:true,expires_at:null,checkout_available:false}:null)
 const p={...program,goal:''}
 render(<Workouts programs={[p]} logs={[]} programId={1} onSelectProgram={vi.fn()} canEdit onChanged={()=>{}} profile={{sex:'male',goal:'maintenance',birth_year:1995,height_cm:180,weight_kg:80,activity:'moderate'}}/>)
 fireEvent.click(screen.getByRole('button',{name:'О программе'}))
 fireEvent.click(within(screen.getByRole('dialog',{name:'О программе'})).getByRole('button',{name:/Задать цель/}))
 expect(await screen.findByRole('heading',{name:'Цель',level:1})).toBeTruthy()
 expect(screen.queryByRole('region',{name:'Подписка NEXTLY PRO'})).toBeNull()
})

test('the program guidance card opens the exact shared FAQ and back restores the same catalog program',async()=>{
 apiMock.mockImplementation(async url=>url==='/api/faq'?{topics:[{id:'gym',title:'Тренировки'}],items:[{id:510,topic:'gym',q:'Как заниматься и прогрессировать?',a:'Начни с разминки.'}]}:null)
 render(<Workouts programs={[program]} logs={[]} programId={null} onSelectProgram={vi.fn()} canEdit onChanged={()=>{}}/>)
 fireEvent.click(screen.getByRole('button',{name:'Программы'}))
 fireEvent.click(screen.getByRole('button',{name:'Средний уровень'}))
 fireEvent.click(screen.getByRole('button',{name:'Посмотреть тренировки'}))
 fireEvent.click(screen.getByRole('button',{name:/Как заниматься и прогрессировать/}))
 expect(await screen.findByText('Начни с разминки.')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:/Назад/}))
 expect(screen.getByRole('heading',{name:'PPL'})).toBeTruthy()
 expect(screen.getByRole('button',{name:/Как заниматься и прогрессировать/})).toBeTruthy()
})
