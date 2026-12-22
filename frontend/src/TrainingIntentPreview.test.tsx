import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import TrainingIntentPreview from './TrainingIntentPreview'
import { api } from './telegram'

vi.mock('./telegram', () => ({
  api: vi.fn(),
  postJson: (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) }),
}))

afterEach(cleanup)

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
  render(<TrainingIntentPreview profileGoal="maintenance" onSave={save} />)
  fireEvent.click(screen.getByText('Собрать адаптивную программу'))
  fireEvent.change(screen.getByLabelText('Силовой приоритет'), { target: { value: 'bench' } })
  fireEvent.click(screen.getByLabelText('Штанга'))
  fireEvent.change(screen.getByLabelText('Минимальный шаг общего веса штанги'), { target: { value: '2.5' } })
  fireEvent.click(screen.getByText('Задать измеримую цель'))
  fireEvent.change(screen.getByLabelText('Целевой вес штанги, кг'), { target: { value: '75' } })
  fireEvent.change(screen.getByLabelText('Сколько повторов в подходе'), { target: { value: '8' } })
  fireEvent.click(screen.getByRole('button', { name: 'Показать план' }))
  expect(api).toHaveBeenCalledWith('/api/programs/generate/preview', {
    method: 'POST', body: JSON.stringify({ goal: 'maintain', priority: 'bench', equipment: ['Штанга'], cycle_weeks: 8, barbell_step_kg: 2.5, target_reps: 8, target_weight_kg: 75 }),
  })
  expect(await screen.findByText('Жим штанги лежа')).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить новой программой' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith({
    adaptive: true, training_request:request, training_intake:{ priority:"bench", benchmarks:{}, target_reps:8, target_weight_kg:75 }, cycle_weeks: 8, strength_target: { exercise_id: 7, reps: 8, weight_kg: 75 }, name: 'Мой план · Поддерживать форму', days: [{ name:'Всё тело', exercises:[
      { exercise_id:7, sets:2, reps:'6-8', rest_seconds:120, load_step_kg: 2.5 },
    ] }],
  }))
})

it('shows saved strength benchmarks and changes questions immediately with the focus', () => {
  render(<TrainingIntentPreview profileGoal="maintenance" onSave={vi.fn()} initialIntake={{
    priority:'powerlifting', benchmarks:{bench:{reps:8,weight_kg:60}},
  }} />)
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
  render(<TrainingIntentPreview profileGoal="maintenance" onSave={save} initialRequest={{goal:'maintain',priority:'none',equipment:[],cycle_weeks:4,benchmarks:{},schedule:{kind:'2_2',anchor:'2026-12-20'}}}/>)
  fireEvent.change(screen.getByLabelText('Первый выходной'),{target:{value:'2026-12-21'}})
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText('День A · ~25 мин')
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string).schedule).toEqual({kind:'2_2',anchor:'2026-12-21'})
  expect(screen.getByText(/21.12/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Сохранить новой программой'}))
  await waitFor(()=>expect(save).toHaveBeenCalledWith(expect.objectContaining({schedule:{kind:'2_2',anchor:'2026-12-21'}})))
})

it('explains why a movement was selected and distinguishes seconds from repetitions', async () => {
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'Стартовый план',cycle_weeks:4,training_request:{priority:'none',benchmarks:{},goal:'maintain',equipment:[],cycle_weeks:4},
    days:[{name:'День A',estimated_minutes:20,exercises:[
      {exercise_id:9,name:'Планка',sets:2,reps:'20-30',unit:'seconds',rest_seconds:60,role:'Корпус',notes:'Остановись при потере техники.'},
    ]}]})
  const save=vi.fn().mockResolvedValue(undefined)
  render(<TrainingIntentPreview profileGoal="maintenance" onSave={save}/>)
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  expect(await screen.findByText(/2 × 20-30 сек/)).toBeTruthy()
  expect(screen.getByText('Остановись при потере техники.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Сохранить новой программой'}))
  await waitFor(()=>expect(save).toHaveBeenCalledWith(expect.objectContaining({days:[{name:'День A',exercises:[
    expect.objectContaining({unit:'seconds',notes:'Остановись при потере техники.'})
  ]}]})))
})

it('shows missing movement coverage and calibration instead of claiming a balanced plan',async()=>{
  vi.mocked(api).mockResolvedValue({goal_label:'Снизить долю жира',explanation:'Стартовый план',cycle_weeks:4,
    quality:{status:'limited',calibration_exercises:2,sets_per_rotation:{knee:4,press:4,hip:4},limitations:[{code:'missing_pull',message:'Не хватает полноценной тяги для спины.'}]},
    days:[{name:'День A',estimated_minutes:20,exercises:[{exercise_id:1,name:'Присед',sets:2,reps:'8-12',rest_seconds:90,notes:'Калибровка: подбери рабочий вес.',calibration:'external_load'}]}]})
  render(<TrainingIntentPreview profileGoal="fat_loss" onSave={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  expect(await screen.findByText('Не хватает полноценной тяги для спины.')).toBeTruthy()
  expect(screen.getByText(/Калибровка нагрузки: 2/)).toBeTruthy()
  expect(screen.getByText(/Калибровка: подбери рабочий вес/)).toBeTruthy()
})

it('different push-up geometry is explicit and switching variants clears stale reps',async()=>{
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'Посильный старт',cycle_weeks:4,
    days:[{name:'A',estimated_minutes:20,exercises:[{exercise_id:9,name:'Отжимания от опоры',sets:2,reps:'4-6',rest_seconds:90}]}]})
  render(<TrainingIntentPreview profileGoal="maintenance" onSave={vi.fn()} initialIntake={{priority:'pushups',benchmarks:{pushups:{reps:12,mode:'wall'}}}}/>)
  fireEvent.change(screen.getByLabelText('Отжимания: вариант'),{target:{value:'incline'}})
  expect((screen.getByLabelText('Отжимания: текущие повторы') as HTMLInputElement).value).toBe('')
  fireEvent.change(screen.getByLabelText('Отжимания: текущие повторы'),{target:{value:'8'}})
  fireEvent.click(screen.getByLabelText('Устойчивая опора'))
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
  render(<TrainingIntentPreview profileGoal="maintenance" onSave={save}/>)
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText(/Проверенный план/)
  fireEvent.click(screen.getByRole('button',{name:'Сохранить новой программой'}))
  await waitFor(()=>expect(save).toHaveBeenCalledWith(expect.objectContaining({training_request:request})))
})

it('current client never saves an unchecked plan from an older server',async()=>{
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'Старый сервер',cycle_weeks:4,
    days:[{name:'A',estimated_minutes:20,exercises:[{exercise_id:1,name:'Присед',sets:2,reps:'8-12',rest_seconds:90}]}]})
  const save=vi.fn()
  render(<TrainingIntentPreview profileGoal="maintenance" onSave={save}/>)
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText(/Старый сервер/)
  fireEvent.click(screen.getByRole('button',{name:'Сохранить новой программой'}))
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
  render(<TrainingIntentPreview profileGoal="fat_loss" profileEquipment={['dumbbells']} onSave={save}
    initialRequest={source as any} initiallyOpen />)
  expect((screen.getByRole('radio',{name:'Набрать мышцы',hidden:true}) as HTMLInputElement).checked).toBe(true)
  expect((screen.getByLabelText('Силовой приоритет') as HTMLSelectElement).value).toBe('bench')
  expect((screen.getByLabelText('Стойки') as HTMLInputElement).checked).toBe(true)
  expect((screen.getByLabelText('Гантели') as HTMLInputElement).checked).toBe(false)
  expect((screen.getByRole('radio',{name:'Вахта 7/7 · тренировки на межвахте',hidden:true}) as HTMLInputElement).checked).toBe(true)
  expect(screen.queryByRole('radiogroup',{name:'Длительность блока',hidden:true})).toBeNull()
  fireEvent.click(screen.getByRole('radio',{name:'Поддерживать форму',hidden:true}))
  fireEvent.change(screen.getByLabelText('Силовой приоритет'),{target:{value:'none'}})
  fireEvent.click(screen.getByRole('button',{name:'Без инвентаря'}))
  fireEvent.click(screen.getByLabelText('Гиря'))
  fireEvent.click(screen.getByRole('radio',{name:'20 мин',hidden:true}))
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText('Присед с гирей',{exact:false})
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string)).toMatchObject({goal:'maintain',priority:'none',equipment:['Гиря','Гири'],session_minutes:20,cycle_weeks:12})
  expect(save).not.toHaveBeenCalled()
})

it('uses accessible goal posters and compact time controls while keeping the verified preview payload', async () => {
  vi.mocked(api).mockResolvedValue({goal_label:'Набрать мышцы',explanation:'План',cycle_weeks:4,
    days:[{name:'A',estimated_minutes:20,exercises:[]}]})
  render(<TrainingIntentPreview profileGoal="maintenance" initiallyOpen replacing onCancel={vi.fn()} onSave={vi.fn()}/>)
  expect(screen.getByRole('heading',{name:'Мои цели'})).toBeTruthy()
  expect(document.querySelector('.intent-hero .day-mascot')).toBeTruthy()
  expect(screen.getByRole('radio',{name:'Поддерживать форму'})).toHaveProperty('checked',true)
  fireEvent.click(screen.getByRole('radio',{name:'Набрать мышцы'}))
  fireEvent.click(screen.getByRole('radio',{name:'20 мин'}))
  expect(screen.queryByRole('radiogroup',{name:'Длительность блока'})).toBeNull()
  fireEvent.click(screen.getByRole('checkbox',{name:'Гантели'}))
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  await screen.findByText('Набрать мышцы',{selector:'h3'})
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string)).toMatchObject({goal:'gain_muscle',session_minutes:20,cycle_weeks:8,equipment:['Гантели','Гантель']})
})

it('changes the schedule directly through the rhythm controls and keeps the selected days in the request', async()=>{
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'План',cycle_weeks:8,days:[]})
  render(<TrainingIntentPreview profileGoal="maintenance" initiallyOpen onCancel={vi.fn()} onSave={vi.fn()}/>)
  const schedule=screen.getByRole('radiogroup',{name:'График тренировок'})
  expect(schedule).toBeTruthy()
  fireEvent.click(screen.getByRole('radio',{name:'Свои дни недели'}))
  fireEvent.click(screen.getByRole('checkbox',{name:'Ср'}))
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string).schedule).toEqual({kind:'weekly',weekdays:[0,4]})
})

it.each(['male','female'] as const)('shows four goal photographs matching the %s profile', (profileSex) => {
  render(<TrainingIntentPreview profileGoal="maintenance" profileSex={profileSex} initiallyOpen onSave={vi.fn()}/>)
  const photos = Array.from(document.querySelectorAll('.intent-goal-art img'), img=>img.getAttribute('src'))
  expect(photos).toEqual(['fat-loss','muscle-gain','maintain','recomposition'].map(goal=>'/images/training-goals/'+goal+'-'+profileSex+'.jpg'))
})

it('restores the original flexible gear ordering and keeps neon section numbering', () => {
  render(<TrainingIntentPreview profileGoal="maintenance" initiallyOpen onSave={vi.fn()}/>)
  expect(Array.from(document.querySelectorAll('.intent-section-head > span:first-child'),el=>el.textContent)).toEqual(['1.','2.','3.','4.'])
  const options = Array.from(document.querySelectorAll('.intent-gear-options'),group=>Array.from(group.querySelectorAll('input'),input=>input.getAttribute('aria-label')))
  expect(options).toEqual([
    ['Штанга','Стойки','Скамья','EZ-гриф','Гантели','Гиря'],
    ['Турник','Брусья','Резиновая петля','Эспандер','Устойчивая опора'],
    ['Блочный тренажёр','Другие тренажёры'],
  ])
})

it('offers ordinary calendar choices without shift patterns and chooses a weekly training frequency', () => {
  vi.mocked(api).mockResolvedValue({goal_label:'Поддерживать форму',explanation:'План',cycle_weeks:8,days:[]})
  render(<TrainingIntentPreview profileGoal="maintenance" initiallyOpen onSave={vi.fn()}/>)
  expect(screen.queryAllByRole('radio',{name:/2\/2|7\/7/})).toHaveLength(0)
  fireEvent.click(screen.getByRole('radio',{name:'Свободный график'}))
  expect(screen.getByRole('radiogroup',{name:'Тренировок в неделю'})).toBeTruthy()
  fireEvent.click(screen.getByRole('radio',{name:'2'}))
  fireEvent.click(screen.getByRole('button',{name:'Показать план'}))
  expect(JSON.parse(vi.mocked(api).mock.calls.at(-1)![1]!.body as string)).toMatchObject({schedule:{kind:'flexible',sessions:2},cycle_weeks:8})
})
