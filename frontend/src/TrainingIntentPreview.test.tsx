import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import TrainingIntentPreview from './TrainingIntentPreview'
import { api } from './telegram'

vi.mock('./telegram', () => ({
  api: vi.fn(),
  postJson: (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) }),
}))

afterEach(cleanup)
const next = () => fireEvent.click(screen.getByRole('button',{name:'Далее'}))
const finishGear = () => {for(let i=0;i<5&&screen.queryByRole('heading',{name:'Инвентарь',level:1});i++)next()}
function begin(step = 0) {
  fireEvent.click(screen.getByRole('button',{name:'Уточнить цели'}))
  for (let i=0;i<Math.min(step,2);i++) next()
  if(step===3)finishGear()
}

it('sends only checked equipment, previews the priority, and saves only when asked', async () => {
  const request={goal:'maintain',priority:'bench',equipment:['Штанга'],cycle_weeks:8,barbell_step_kg:2.5,benchmarks:{},target_reps:8,target_weight_kg:75}
  vi.mocked(api).mockResolvedValue({
    goal_label: 'Поддерживать форму', explanation: 'Без обязательной прибавки', cycle_weeks: 8,training_request:request,
    strength_target: { exercise_id: 7, reps: 8, weight_kg: 75 },
    days: [{ name: 'Всё тело', estimated_minutes: 25, exercises: [
      { exercise_id: 7, name: 'Жим штанги лежа', sets: 2, reps: '6-8', rest_seconds: 120, priority: true, load_step_kg: 2.5 },
    ] }],
  })
  const save = vi.fn().mockResolvedValue(undefined)
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={save} />)
  begin(1)
  fireEvent.change(screen.getByLabelText('Силовой приоритет'), { target: { value: 'bench' } })
  fireEvent.click(screen.getByText('Задать измеримую цель'))
  fireEvent.change(screen.getByLabelText('Целевой вес штанги, кг'), { target: { value: '75' } })
  fireEvent.change(screen.getByLabelText('Сколько повторов в подходе'), { target: { value: '8' } })
  next()
  fireEvent.click(screen.getByLabelText('Штанга'))
  next();next();next()
  fireEvent.change(screen.getByLabelText('Минимальный шаг общего веса штанги'), { target: { value: '2.5' } })
  next()
  fireEvent.click(screen.getByRole('button', { name: 'Показать план' }))
  expect(api).toHaveBeenCalledWith('/api/programs/generate/preview', {
    method: 'POST', body: JSON.stringify({ goal: 'maintain', priority: 'bench', equipment: ['Штанга'], machine_access:{level:'none',types:[]}, cycle_weeks: 8, barbell_step_kg: 2.5, target_reps: 8, target_weight_kg: 75 }),
  })
  expect(await screen.findByText('Жим штанги лежа')).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Готово' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith({
    adaptive: true, training_request:request, training_intake:{ priority:"bench", benchmarks:{}, target_reps:8, target_weight_kg:75 }, cycle_weeks: 8, strength_target: { exercise_id: 7, reps: 8, weight_kg: 75 }, name: 'Мой план · Поддерживать форму', days: [{ name:'Всё тело', exercises:[
      { exercise_id:7, sets:2, reps:'6-8', rest_seconds:120, load_step_kg: 2.5 },
    ] }],
  }))
})

it('shows saved strength benchmarks and changes questions immediately with the focus', () => {
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={vi.fn()} initialIntake={{
    priority:'powerlifting', benchmarks:{bench:{reps:8,weight_kg:60}},
  }} />)
  begin(1)
  expect((screen.getByLabelText('Жим лёжа: текущий вес, кг') as HTMLInputElement).value).toBe('60')
  expect(screen.getByLabelText('Присед: текущие повторы')).toBeTruthy()
  expect(screen.getByLabelText('Становая тяга: текущие повторы')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Силовой приоритет'), { target: { value: 'pushups' } })
  expect(screen.queryByLabelText('Жим лёжа: текущий вес, кг')).toBeNull()
  expect(screen.getByLabelText('Отжимания: текущие повторы')).toBeTruthy()
})

it('shift schedule overrides profile frequency and persists the chosen anchor', async () => {
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'По графику',cycle_weeks:4,
    schedule:{kind:'2_2',anchor:'2026-12-21'},training_request:{priority:'none',benchmarks:{},goal:'maintain',equipment:[],cycle_weeks:4,schedule:{kind:'2_2',anchor:'2026-12-21'}},schedule_dates:['2026-12-21','2026-12-25'],
    days:[{name:'День A',estimated_minutes:25,exercises:[{exercise_id:7,name:'Присед',sets:2,reps:'8',rest_seconds:120}]}]})
  const save=vi.fn().mockResolvedValue(undefined)
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={save} initialRequest={{goal:'maintain',priority:'none',equipment:[],cycle_weeks:4,benchmarks:{},schedule:{kind:'2_2',anchor:'2026-12-20'}}}/>)
  begin(3)
  fireEvent.change(screen.getByLabelText('Первый выходной'),{target:{value:'2026-12-21'}})
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText('День A · ~25 мин')
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string).schedule).toEqual({kind:'2_2',anchor:'2026-12-21'})
  expect(screen.getByText(/21.12/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Готово'}))
  await waitFor(()=>expect(save).toHaveBeenCalledWith(expect.objectContaining({schedule:{kind:'2_2',anchor:'2026-12-21'}})))
})

it('explains why a movement was selected and distinguishes seconds from repetitions', async () => {
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'Стартовый план',cycle_weeks:4,training_request:{priority:'none',benchmarks:{},goal:'maintain',equipment:[],cycle_weeks:4},
    days:[{name:'День A',estimated_minutes:20,exercises:[
      {exercise_id:9,name:'Планка',sets:2,reps:'20-30',unit:'seconds',rest_seconds:60,role:'Корпус',notes:'Остановись при потере техники.'},
    ]}]})
  const save=vi.fn().mockResolvedValue(undefined)
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={save}/>)
  begin(3)
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  expect(await screen.findByText(/2 × 20-30 сек/)).toBeTruthy()
  expect(screen.getByText('Остановись при потере техники.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Готово'}))
  await waitFor(()=>expect(save).toHaveBeenCalledWith(expect.objectContaining({days:[{name:'День A',exercises:[
    expect.objectContaining({unit:'seconds',notes:'Остановись при потере техники.'})
  ]}]})))
})

it('shows missing movement coverage and calibration instead of claiming a balanced plan',async()=>{
  vi.mocked(api).mockResolvedValue({goal_label:'Снизить долю жира',explanation:'Стартовый план',cycle_weeks:4,
    quality:{status:'limited',calibration_exercises:2,sets_per_rotation:{knee:4,press:4,hip:4},limitations:[{code:'missing_pull',message:'Не хватает полноценной тяги для спины.'}]},
    days:[{name:'День A',estimated_minutes:20,exercises:[{exercise_id:1,name:'Присед',sets:2,reps:'8-12',rest_seconds:90,notes:'Калибровка: подбери рабочий вес.',calibration:'external_load'}]}]})
  render(<TrainingIntentPreview initiallyOpen profileGoal="fat_loss" onSave={vi.fn()}/>)
  begin(3)
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  expect(await screen.findByText('Не хватает полноценной тяги для спины.')).toBeTruthy()
  expect(screen.getByText(/Подбери стартовый вес в 2 упражнениях/)).toBeTruthy()
  expect(screen.getByText(/Калибровка: подбери рабочий вес/)).toBeTruthy()
})

it('different push-up geometry is explicit and switching variants clears stale reps',async()=>{
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'Посильный старт',cycle_weeks:4,
    days:[{name:'A',estimated_minutes:20,exercises:[{exercise_id:9,name:'Отжимания от опоры',sets:2,reps:'4-6',rest_seconds:90}]}]})
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={vi.fn()} initialIntake={{priority:'pushups',benchmarks:{pushups:{reps:12,mode:'wall'}}}}/>)
  begin(1)
  fireEvent.change(screen.getByLabelText('Отжимания: вариант'),{target:{value:'incline'}})
  expect((screen.getByLabelText('Отжимания: текущие повторы') as HTMLInputElement).value).toBe('')
  fireEvent.change(screen.getByLabelText('Отжимания: текущие повторы'),{target:{value:'8'}})
  next();next()
  fireEvent.click(screen.getByLabelText('Устойчивая опора'))
  finishGear()
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText(/Отжимания от опоры/)
  const payload=JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string)
  expect(payload.benchmarks.pushups).toEqual({reps:8,mode:'incline'})
  expect(payload.equipment).toEqual(['Платформа'])
})

it('sends the server-verified request with the saved preview, not only the displayed sets',async()=>{
  const request={goal:'maintain',priority:'none',equipment:[],cycle_weeks:4,benchmarks:{},
    schedule:{kind:'flexible',sessions:2,anchor:'2026-12-22'}}
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'Проверенный план',cycle_weeks:4,
    schedule:request.schedule,training_request:request,
    days:[{name:'A',estimated_minutes:20,exercises:[{exercise_id:1,name:'Присед',sets:2,reps:'8-12',rest_seconds:90}]}]})
  const save=vi.fn().mockResolvedValue(undefined)
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={save}/>)
  begin(3)
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText(/Проверенный план/)
  fireEvent.click(screen.getByRole('button',{name:'Готово'}))
  await waitFor(()=>expect(save).toHaveBeenCalledWith(expect.objectContaining({training_request:request})))
})

it('current client never saves an unchecked plan from an older server',async()=>{
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'Старый сервер',cycle_weeks:4,
    days:[{name:'A',estimated_minutes:20,exercises:[{exercise_id:1,name:'Присед',sets:2,reps:'8-12',rest_seconds:90}]}]})
  const save=vi.fn()
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={save}/>)
  begin(3)
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText(/Старый сервер/)
  fireEvent.click(screen.getByRole('button',{name:'Готово'}))
  expect(screen.getByRole('alert').textContent).toContain('Сервер не подтвердил')
  expect(save).not.toHaveBeenCalled()
})

it('prefills the exact saved plan and only changes checked gear, goal and available time after preview', async () => {
  const source={goal:'gain_muscle',priority:'bench',benchmarks:{bench:{reps:8,weight_kg:75}},target_reps:1,target_weight_kg:100,
    equipment:['Штанга','Стойки','Скамья','Блок'],cycle_weeks:12,barbell_step_kg:2.5,schedule:{kind:'7_7',anchor:'2026-12-21',sessions:2},session_minutes:45} as const
  const save=vi.fn().mockResolvedValue(undefined)
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'Новые условия',cycle_weeks:12,
    training_request:{...source,goal:'maintain',priority:'none',benchmarks:{},equipment:['Гиря','Гири'],session_minutes:20},
    days:[{name:'A',estimated_minutes:19,exercises:[{exercise_id:9,name:'Присед с гирей',sets:2,reps:'8',rest_seconds:90}]}]})
  render(<TrainingIntentPreview initiallyOpen profileGoal="fat_loss" profileEquipment={['dumbbells']} onSave={save}
    initialRequest={source as any} />)
  begin()
  expect((screen.getByRole('radio',{name:'Набрать мышцы'}) as HTMLInputElement).checked).toBe(true)
  fireEvent.click(screen.getByRole('radio',{name:'Поддерживать форму'}))
  next()
  expect((screen.getByLabelText('Силовой приоритет') as HTMLSelectElement).value).toBe('bench')
  fireEvent.change(screen.getByLabelText('Силовой приоритет'),{target:{value:'none'}})
  next()
  expect((screen.getByLabelText('Стойки') as HTMLInputElement).checked).toBe(true)
  expect((screen.getByLabelText('Гантели') as HTMLInputElement).checked).toBe(false)
  for (const box of screen.getAllByRole('checkbox') as HTMLInputElement[]) { if (box.checked) fireEvent.click(box) }
  fireEvent.click(screen.getByLabelText('Гиря'))
  finishGear()
  expect((screen.getByRole('radio',{name:'Вахта 7/7 · тренировки на межвахте'}) as HTMLInputElement).checked).toBe(true)
  expect(screen.queryByRole('radiogroup',{name:'Длительность блока'})).toBeNull()
  fireEvent.click(screen.getByRole('radio',{name:'20 мин'}))
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText('Присед с гирей',{exact:false})
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string)).toMatchObject({goal:'maintain',priority:'none',equipment:['Гиря','Гири'],session_minutes:20,cycle_weeks:12})
  expect(save).not.toHaveBeenCalled()
})

it('uses accessible goal posters and compact time controls while keeping the verified preview payload', async () => {
  vi.mocked(api).mockResolvedValue({goal_label:'Набрать мышцы',explanation:'План',cycle_weeks:4,
    days:[{name:'A',estimated_minutes:20,exercises:[]}]})
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" replacing onCancel={vi.fn()} onSave={vi.fn()}/>)
  expect(screen.getByRole('heading',{name:'Основная цель'})).toBeTruthy()
  expect(document.querySelector('.intent-hero .day-mascot')).toBeTruthy()
  begin()
  expect(screen.getByRole('radio',{name:'Поддерживать форму'})).toHaveProperty('checked',true)
  fireEvent.click(screen.getByRole('radio',{name:'Набрать мышцы'}))
  next(); next()
  fireEvent.click(screen.getByRole('checkbox',{name:'Гантели'}))
  finishGear()
  fireEvent.click(screen.getByRole('radio',{name:'20 мин'}))
  expect(screen.queryByRole('radiogroup',{name:'Длительность блока'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText('Набрать мышцы',{selector:'h3'})
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string)).toMatchObject({goal:'gain_muscle',session_minutes:20,cycle_weeks:8,equipment:['Гантели','Гантель']})
})

it('changes the schedule directly through the rhythm controls and keeps the selected days in the request', async()=>{
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'План',cycle_weeks:8,days:[]})
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onCancel={vi.fn()} onSave={vi.fn()}/>)
  begin(3)
  const schedule=screen.getByRole('radiogroup',{name:'График тренировок'})
  expect(schedule).toBeTruthy()
  fireEvent.click(screen.getByRole('radio',{name:'Свои дни недели'}))
  fireEvent.click(screen.getByRole('checkbox',{name:'Ср'}))
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string).schedule).toEqual({kind:'weekly',weekdays:[0,4]})
})

it.each(['male','female'] as const)('shows four goal photographs matching the %s profile', (profileSex) => {
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" profileSex={profileSex} onSave={vi.fn()}/>)
  begin()
  const photos = Array.from(document.querySelectorAll('.intent-goal-art img'), img=>img.getAttribute('src'))
  expect(photos).toEqual(['fat-loss','muscle-gain','maintain','recomposition'].map(goal=>'/images/training-goals/'+goal+'-'+profileSex+'.jpg'))
})

it('restores the original flexible gear ordering and keeps neon section numbering', () => {
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={vi.fn()}/>)
  begin()
  expect(document.querySelector('.intent-step-number')?.textContent).toEqual('1.')
  next()
  expect(document.querySelector('.intent-step-number')?.textContent).toEqual('2.')
  next()
  expect(document.querySelector('.intent-step-number')?.textContent).toEqual('3.')
  const options = ()=>Array.from(document.querySelectorAll('.intent-gear-options'),group=>Array.from(group.querySelectorAll('input'),input=>input.getAttribute('aria-label')))
  expect(options()).toEqual([['Штанга','Стойки','Скамья','EZ-гриф','Гантели','Гиря']])
  next()
  expect(options()).toEqual([['Турник','Брусья','Резиновая петля','Эспандер','Устойчивая опора']])
  finishGear()
  expect(document.querySelector('.intent-step-number')?.textContent).toEqual('4.')
})

it('offers ordinary calendar choices without shift patterns and chooses a weekly training frequency', () => {
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'План',cycle_weeks:8,days:[]})
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={vi.fn()}/>)
  begin(3)
  expect(screen.queryAllByRole('radio',{name:/2\/2|7\/7/})).toHaveLength(0)
  fireEvent.click(screen.getByRole('radio',{name:'Свободный график'}))
  expect(screen.getByRole('radiogroup',{name:'Тренировок в неделю'})).toBeTruthy()
  fireEvent.click(screen.getByRole('radio',{name:'2'}))
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string)).toMatchObject({schedule:{kind:'flexible',sessions:2},cycle_weeks:8})
})

it('keeps every workout collapsed initially and offers compact exercise rows and optional advice with a fallback icon', async () => {
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'Развиваем нагрузку постепенно',cycle_weeks:4,training_request:{priority:'none',benchmarks:{},goal:'maintain',equipment:[],cycle_weeks:4},
    days:[{name:'День A',estimated_minutes:20,exercises:[
      {exercise_id:11,name:'Гоблет-приседания',sets:2,reps:'8-12',rest_seconds:90,notes:'Контролируй движение.'},
      {exercise_id:12,name:'Упражнение без изображения QA',sets:2,reps:'8',rest_seconds:60,notes:'Выполняй с запасом.'},
    ]},{name:'День B',estimated_minutes:23,exercises:[]}]})
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={vi.fn()}/>)
  begin(3)
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  const day=await screen.findByText('День A · ~20 мин')
  const sessions=Array.from(document.querySelectorAll<HTMLDetailsElement>('.intent-session'))
  expect(sessions).toHaveLength(2)
  expect(sessions.every(q=>!q.open)).toBe(true)
  const done=screen.getByRole('button',{name:'Готово'})
  expect(done).toBeTruthy()
  sessions[0].open=true
  fireEvent(sessions[0],new Event('toggle'))
  expect(day).toBeTruthy()
  const note=screen.getByText('Контролируй движение.').closest('details')
  expect(note?.open).toBe(false)
  const thumb=screen.getByText('Гоблет-приседания').closest('li')!.querySelector('.intent-exercise-thumb')!
  const icon=thumb.querySelector('svg')
  expect(icon).toBeTruthy()
  const img=thumb.querySelector('img')!
  fireEvent.error(img)
  expect(thumb.querySelector('svg')).toBeTruthy()
  expect(thumb.classList.contains('has-image')).toBe(false)
})


it('selects machine availability separately from confirmed types and clears them when switched to none', async () => {
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'План',cycle_weeks:8,days:[]})
  render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" onSave={vi.fn()}/>)
  begin(); next(); next(); next(); next()
  expect(screen.queryByRole('checkbox',{name:'Жим ногами'})).toBeNull()
  fireEvent.click(screen.getByRole('radio',{name:'Много'}))
  next()
  fireEvent.click(screen.getByRole('checkbox',{name:'Жим ногами'}))
  fireEvent.click(screen.getByRole('checkbox',{name:'Верхний блок'}))
  finishGear(); fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByRole('heading',{name:'Твой план'})
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string)).toMatchObject({equipment:[],machine_access:{level:'many',types:['leg_press','lat_pulldown']}})
  fireEvent.click(screen.getByRole('button',{name:'Изменить'})); next(); next();next();next();next()
  expect(screen.getByRole('checkbox',{name:'Жим ногами'})).toHaveProperty('checked',true)
  fireEvent.click(screen.getByRole('button',{name:'Назад'}))
  fireEvent.click(screen.getByRole('radio',{name:'Нет'}))
  expect(screen.queryByRole('checkbox',{name:'Жим ногами'})).toBeNull()
  finishGear(); fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByRole('heading',{name:'Твой план'})
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string)).toMatchObject({equipment:[],machine_access:{level:'none',types:[]}})
})

it('shows whole block weekly workload, separates primary and assisting sets and preserves rest weeks',async()=>{
  vi.mocked(api).mockResolvedValue({goal_label:'Набрать мышцы',explanation:'План',cycle_weeks:4,
    quality:{status:'ready_to_review',calibration_exercises:0,sets_per_rotation:{press:3},limitations:[],
      calendar_volume:[
        {from:'2026-12-21',to:'2026-12-27',sessions:1,sets_by_role:{press:3},total_working_sets:3,primary_sets:{chest:3},secondary_sets:{triceps:3},unclassified_sets:0,phase_labels:['Рабочая фаза']},
        {from:'2026-12-28',to:'2027-01-03',sessions:0,sets_by_role:{},total_working_sets:0,primary_sets:{},secondary_sets:{},unclassified_sets:0,phase_labels:[]}
      ]},
    days:[{name:'День A',estimated_minutes:35,exercises:[{exercise_id:1,name:'Жим',sets:3,reps:'6-8',rest_seconds:120}]}]})
  render(<TrainingIntentPreview initiallyOpen profileGoal="muscle_gain" onSave={vi.fn()}/>)
  begin(3)
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  expect(await screen.findByText('Нагрузка по неделям')).toBeTruthy()
  expect(screen.getByText('Основные мышцы')).toBeTruthy()
  expect(screen.getByText('Вспомогательные мышцы')).toBeTruthy()
  expect(screen.getByText('Грудь: 3')).toBeTruthy()
  expect(screen.getByText('Трицепс: 3')).toBeTruthy()
  expect(screen.getByText('По выбранному графику занятий нет.')).toBeTruthy()
})

it('explains each phase as numbered workouts and clear actions without changing the backend plan',async()=>{
 const phases=[
  {from_round:1,to_round:2,kind:'calibrate',label:'Вход и калибровка',description:'Старый термин',set_delta:-1},
  {from_round:3,to_round:4,kind:'build',label:'Рабочая фаза',description:'Плановый объём',set_delta:0},
  {from_round:5,to_round:5,kind:'review',label:'Облегчённый круг и оценка',description:'Старый термин',set_delta:-1},
  {from_round:6,to_round:7,kind:'strength_practice',label:'Силовая практика',description:'Старый термин',set_delta:0},
  {from_round:8,to_round:8,kind:'review',label:'Облегчённый круг и оценка',description:'Старый термин',set_delta:-1},
 ]
 vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'План',cycle_weeks:8,phase_plan:phases,days:['A','B','C'].map(name=>({name,estimated_minutes:20,exercises:[]}))})
 render(<TrainingIntentPreview initiallyOpen profileGoal="maintenance" profileMinutes={45} onSave={vi.fn()}/>)
 begin(3)
 expect(document.querySelector('.intent-rhythm-step .intent-meter-head strong .intent-value')?.textContent).toBe('8')
 expect([...document.querySelectorAll('.intent-rhythm-step .intent-meter-head strong .intent-value')].map(x=>x.textContent)).toEqual(['8','45'])
 fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
 const detail=(await screen.findByText('Как будет меняться нагрузка')).closest('details')!
 expect([...detail.querySelectorAll('.plan-phase-range')].map(x=>x.textContent)).toEqual(['Занятия 1–6','Занятия 7–12','Занятия 13–15','Занятия 16–21','Занятия 22–24'])
 expect(detail.textContent).toContain('Подбираем нагрузку')
 expect(detail.textContent).toContain('Постепенно развиваемся')
 expect(detail.textContent).toContain('Снизим нагрузку и сверим результаты')
 expect(detail.textContent).toContain('3–5 вместо 4–6 повторений')
 expect(detail.textContent).not.toContain('Вход и калибровка')
 expect(detail.textContent).not.toContain('Плановый объём')
})
