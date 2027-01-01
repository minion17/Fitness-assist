import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Workouts from './Workouts'
import { api, ApiError } from './telegram'
import type { Program } from './types'

vi.mock('./telegram', async importOriginal => ({
  ...await importOriginal<typeof import('./telegram')>(), api: vi.fn(),tgUser:{id:801},
}))
vi.mock('./MuscleReadiness', () => ({ default: () => null }))
vi.mock('./trainingToday', () => ({ trainingToday: async () => null }))

const apiMock = vi.mocked(api)
const program: Program = {
  id: 1, name: 'Тест', goal: 'custom', level: 'beginner', days_per_week: 1, description: null,
  days: [{ id: 11, day_name: 'Кор', day_order: 0, exercises: [
    { exercise_id: 7, name: 'Планка', sets: 2, reps: '30', rest_seconds: 20, unit: 'seconds', notes: null },
  ] }],
}
const show = () => render(<Workouts programs={[program]} logs={[]} programId={1}
  onSelectProgram={() => {}} canEdit onChanged={() => {}} onMinimize={() => {}} />)
const savedBodies = () => apiMock.mock.calls.filter(([url]) => url.endsWith('/sets'))
  .map(([, options]) => {const {client_request_id,...body}=JSON.parse(options!.body as string);expect(client_request_id).toMatch(/^[0-9a-f-]{36}$/);return body})

beforeEach(() => {
  localStorage.clear()
  apiMock.mockReset()
  apiMock.mockImplementation(async url => url.startsWith('/api/exercises/last') ? {}
    : url === '/api/workout-logs' ? { id: 99, title: 'Кор' }
      : url.endsWith('/sets') ? { id: 101, record: null, xp_awarded: 0 } : { ok: true })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

test('a running timed set continues across collapse with its original set and elapsed time', async () => {
  const start = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(start)
  const first = show()
  fireEvent.click(screen.getByRole('button', { name: 'Начать тренировку' }))
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить подход 1' }))
  await waitFor(() => expect(screen.getByRole('group', { name: 'Управление отдыхом' })).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'Засечь время' }))
  clock.mockReturnValue(start + 47000)
  fireEvent.click(screen.getByLabelText('Меню тренировки'))
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть' }))
  first.unmount()

  clock.mockReturnValue(start + 60000)
  show()
  expect(screen.getByRole('button', { name: 'Завершить подход' })).toBeTruthy()
  expect(screen.getByRole('timer').textContent).toBe('01:00')
  fireEvent.click(screen.getByRole('button', { name: 'Завершить подход' }))
  await waitFor(() => expect(screen.getByRole('group', { name: 'Управление отдыхом' })).toBeTruthy())
  expect(savedBodies()).toEqual([
    { exercise_id: 7, set_number: 1, duration_seconds: 30, weight_kg: 0 },
    { exercise_id: 7, set_number: 2, duration_seconds: 60, weight_kg: 0 },
  ])
})

test('a stopped timed set retains its measured seconds after a failed save and reload', async () => {
  const start = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(start)
  let failSave = true
  apiMock.mockImplementation(async url => {
    if (url.startsWith('/api/exercises/last')) return {}
    if (url === '/api/workout-logs') return { id: 99, title: 'Кор' }
    if (url.endsWith('/sets')) {
      if (failSave) throw new ApiError(422, 'Подход не сохранился')
      return { id: 101, record: null, xp_awarded: 0 }
    }
    return { ok: true }
  })
  const first = show()
  fireEvent.click(screen.getByRole('button', { name: 'Начать тренировку' }))
  fireEvent.click(screen.getByRole('button', { name: 'Засечь время' }))
  clock.mockReturnValue(start + 47000)
  fireEvent.click(screen.getByRole('button', { name: 'Завершить подход' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Сохранить подход' })).toBeTruthy())
  first.unmount()

  clock.mockReturnValue(start + 137000)
  show()
  expect(screen.getByRole('timer').textContent).toBe('00:47')
  failSave = false
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить подход' }))
  await waitFor(() => expect(screen.getByRole('group', { name: 'Управление отдыхом' })).toBeTruthy())
  expect(savedBodies()).toEqual([
    { exercise_id: 7, set_number: 1, duration_seconds: 47, weight_kg: 0 },
    { exercise_id: 7, set_number: 1, duration_seconds: 47, weight_kg: 0 },
  ])
})

test.each([20000, -1000])('rest and pending rating restore even after rest expires (%i ms)', async remaining => {
  const start = Date.now()
  vi.spyOn(Date, 'now').mockReturnValue(start)
  localStorage.setItem('setly-active-workout:801', JSON.stringify({
    programId: 1, dayId: 11, title: 'Кор', logId: 99, startedAt: start - 60000, cur: 0,
    sets: [[{ reps: '30', weight: '', saved: true, id: 101 }, { reps: '30', weight: '', saved: false }]],
    records: [], rest: null,
    restClock: { end: start + remaining, result: 'Подход 1 · 30 с', ei: 0, si: 0 },
  }))
  show()
  await waitFor(()=>expect(apiMock.mock.calls.some(([url])=>url.startsWith('/api/exercises/last?')&&url.includes('exclude_log_id=99'))).toBe(true))
  expect(screen.getByRole('timer').textContent).toBe(remaining > 0 ? '00:20' : '00:00')
  expect(screen.getByRole('timer').closest('.session-exercise-title')).toBeTruthy()
  expect(document.querySelector('.session-progress [role=timer]')).toBeNull()
  expect(screen.getByRole('group', { name: 'Управление отдыхом' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Отменить' })).toBeTruthy()
})

test('adaptive unknown external load requires explicit weight before saving a set',async()=>{
  apiMock.mockImplementation(async url=>url.endsWith('/feedback')?[]:url.startsWith('/api/exercises/last')?{}:url==='/api/workout-logs'?{id:99,title:'Силовая'}:url.endsWith('/sets')?{id:101,record:null,xp_awarded:0}:{ok:true})
  const adaptive:Program={...program,goal:'nextly_adaptive_v1',cycle:{weeks:4,completed_rounds:0,next_day_id:11},
    days:[{id:11,day_name:'Силовая',day_order:0,exercises:[{exercise_id:7,name:'Жим штанги лежа',source_id:'Barbell_Bench_Press_-_Medium_Grip',
      is_bodyweight:false,sets:2,reps:'4-6',rest_seconds:120,notes:'Калибровка: подбери рабочий вес.'}]}]}
  render(<Workouts programs={[adaptive]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>)
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  expect(screen.queryByText(/Калибровка: подбери рабочий вес/)).toBeNull()
  expect(screen.queryByText('Подсказка по нагрузке')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:/Отметить подход 1/}))
  expect(screen.getByText(/Укажи фактический рабочий вес/)).toBeTruthy()
  expect(savedBodies()).toEqual([])
  fireEvent.change(screen.getByLabelText('Вес следующего подхода, кг'),{target:{value:'30'}})
  fireEvent.click(screen.getByRole('button',{name:/Отметить подход 1/}))
  await waitFor(()=>expect(savedBodies()).toEqual([{exercise_id:7,set_number:1,reps:4,weight_kg:30}]))
})

test('calibrated wall press logs actual distance and never saves an unknown setup',async()=>{
  apiMock.mockImplementation(async url=>url.endsWith('/feedback')?[]:url.startsWith('/api/exercises/last')?{}:url==='/api/workout-logs'?{id:99,title:'Старт'}:url.endsWith('/sets')?{id:101,record:null,xp_awarded:0}:{ok:true})
  const adaptive:Program={...program,goal:'nextly_adaptive_v1',cycle:{weeks:4,completed_rounds:0,next_day_id:11},
    days:[{id:11,day_name:'Старт',day_order:0,exercises:[{exercise_id:7,name:'Отжимания от стены',source_id:'NEXTLY_Wall_Pushup',
      is_bodyweight:true,sets:2,reps:'5-8',rest_seconds:90,notes:'Калибровка: запиши расстояние.'}]}]}
  render(<Workouts programs={[adaptive]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>)
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  fireEvent.click(screen.getByRole('button',{name:/Отметить подход 1/}))
  expect(screen.getByText(/Укажи расстояние до стены/)).toBeTruthy()
  expect(savedBodies()).toEqual([])
  fireEvent.change(screen.getByLabelText('Опора следующего подхода, см'),{target:{value:'50'}})
  fireEvent.click(screen.getByRole('button',{name:/Отметить подход 1/}))
  await waitFor(()=>expect(savedBodies()).toEqual([{exercise_id:7,set_number:1,reps:5,weight_kg:0,assistance:'50'}]))
})

test('first verified bench session keeps the computed starting kilos after feedback loads',async()=>{
  apiMock.mockImplementation(async url=>url.endsWith('/feedback')?[{exercise_id:7,code:'initial_confirmed',message:'Исходный подход',next_target:null}]:url.startsWith('/api/exercises/last')?{}:url==='/api/workout-logs'?{id:99,title:'Силовая'}:url.endsWith('/sets')?{id:101,record:null,xp_awarded:0}:{ok:true})
  const p:Program={...program,goal:'nextly_adaptive_v1',cycle:{weeks:4,completed_rounds:0,next_day_id:11},
    days:[{id:11,day_name:'Силовой жим',day_order:0,exercises:[{exercise_id:7,name:'Жим штанги лежа',source_id:'Barbell_Bench_Press_-_Medium_Grip',is_bodyweight:false,sets:3,reps:'4-6',rest_seconds:180,planned_weights:[72.5,72.5,72.5],notes:'Приоритет'}]}]}
  render(<Workouts programs={[p]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>)
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  await waitFor(()=>expect((screen.getByLabelText('Вес следующего подхода, кг') as HTMLInputElement).value).toBe('72.5'))
})

test('rest remains visible once when switching exercise or opening list, and identifies the preceding exercise',()=>{
 const start=Date.now();vi.spyOn(Date,'now').mockReturnValue(start)
 const p:Program={...program,days:[{...program.days[0],exercises:[...program.days[0].exercises,{exercise_id:8,name:'Скручивания',sets:2,reps:'10',rest_seconds:60,notes:null}]}]}
 localStorage.setItem('setly-active-workout:801',JSON.stringify({programId:1,dayId:11,title:'Кор',logId:99,startedAt:start-60000,cur:0,
 sets:[[{reps:'30',weight:'',saved:true,id:101},{reps:'30',weight:'',saved:false}],[{reps:'10',weight:'',saved:false},{reps:'10',weight:'',saved:false}]],
 records:[],rest:null,restClock:{end:start+20000,result:'Подход 1 · 30 с',ei:0,si:0}}))
 render(<Workouts programs={[p]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>)
 expect(screen.getByRole('timer').textContent).toBe('00:20')
 fireEvent.click(screen.getByRole('tab',{name:'2. Скручивания'}))
 expect(screen.getAllByRole('timer')).toHaveLength(1)
 expect(screen.getByRole('timer').closest('.session-exercise-title')?.querySelector('.session-rest-source')?.textContent).toBe('Отдых после: Планка')
 expect(screen.getByRole('timer').parentElement?.textContent).not.toContain('Планка')
 fireEvent.click(screen.getByRole('button',{name:'Все упражнения'}))
 expect(screen.getAllByRole('timer')).toHaveLength(1)
 expect(screen.getByRole('timer').closest('.session-exercise-title')?.textContent).toContain('Планка')
 expect(document.querySelector('.session-progress [role=timer]')).toBeNull()
})

test('priority guidance is in the information pane, and visible load is not duplicated on the set CTA',async()=>{
  apiMock.mockImplementation(async url=>url.endsWith('/feedback')?[]:url.startsWith('/api/exercises/last')?{}:url==='/api/workout-logs'?{id:99,title:'Силовая'}:url.endsWith('/sets')?{id:101,record:null,xp_awarded:0}:{ok:true})
  const adaptive:Program={...program,goal:'nextly_adaptive_v1',cycle:{weeks:4,completed_rounds:0,next_day_id:11},
    days:[{id:11,day_name:'Силовая',day_order:0,exercises:[{exercise_id:7,name:'Жим штанги лежа',source_id:'Barbell_Bench_Press_-_Medium_Grip',
      is_bodyweight:false,sets:2,reps:'4-6',rest_seconds:120,notes:'Приоритетное движение: старт с 2–3 повторами в запасе; вес уточни по фактическому усилию. Калибровка: подбери рабочий вес.'}]}]}
  render(<Workouts programs={[adaptive]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>)
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  expect(screen.queryByText(/Приоритетное движение/)).toBeNull()
  expect(screen.queryByText(/Калибровка: подбери рабочий вес/)).toBeNull()
  expect(screen.queryByText('Подсказка по нагрузке')).toBeNull()
  fireEvent.change(screen.getByLabelText('Вес следующего подхода, кг'),{target:{value:'30'}})
  const mark=screen.getByRole('button',{name:/Отметить подход 1/})
  expect(mark.textContent).not.toContain('кг')
  expect(mark.getAttribute('aria-label')).not.toContain('кг')
  fireEvent.click(screen.getByRole('button',{name:'Как выполнять Жим штанги лежа'}))
  expect(screen.getByText(/Приоритетное движение/)).toBeTruthy()
  expect(screen.getByText(/Калибровка: подбери рабочий вес/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Закрыть упражнение'}))
  fireEvent.click(mark)
  await waitFor(()=>expect(savedBodies()).toEqual([{exercise_id:7,set_number:1,reps:4,weight_kg:30}]))
})

test('failed completion does not display a success animation or buzz', async()=>{
  const {haptic}=await import('./haptics')
  expect(typeof haptic).toBe('function')
  const haptics=vi.spyOn(await import('./haptics'),'haptic')
  apiMock.mockImplementation(async url=>{
    if(url.endsWith('/complete'))throw new ApiError(422,'Нет подтверждения тренировки')
    return url.startsWith('/api/exercises/last')?{}:url==='/api/workout-logs'?{id:99}:url.endsWith('/sets')?{id:101,record:null}:{ok:true}
  })
  const single:Program={...program,days:[{...program.days[0], exercises:[{...program.days[0].exercises[0],sets:1,rest_seconds:0}]}]}
  render(<Workouts programs={[single]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>)
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  fireEvent.click(screen.getByRole('button',{name:'Сохранить подход 1'}))
  expect(await screen.findByText('Нет подтверждения тренировки')).toBeTruthy()
  expect(screen.queryByRole('region',{name:'Итоги тренировки'})).toBeNull()
  expect(haptics.mock.calls.filter(([kind])=>kind==='success')).toHaveLength(0)
  haptics.mockRestore()
})

test('standard squat with incomplete previous weight exposes a blank working-weight field before confirming the set',async()=>{
  apiMock.mockImplementation(async url=>url.startsWith('/api/exercises/last')?{7:{date:'2026-12-25',sets:[{reps:6,weight_kg:77.5,duration_seconds:null}],effort:'hard'}}:url==='/api/workout-logs'?{id:99,title:'Ноги'}:url.endsWith('/sets')?{id:101,record:null,xp_awarded:0}:{ok:true})
  const standard:Program={...program,goal:'custom',days:[{id:11,day_name:'Ноги',day_order:0,exercises:[{exercise_id:7,name:'Приседания со штангой',source_id:'Barbell_Squat',is_bodyweight:false,sets:4,reps:'6-8',rest_seconds:120,notes:null}]}]}
  render(<Workouts programs={[standard]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>)
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  expect(await screen.findByRole('group',{name:'Прошлый результат'})).toBeTruthy()
  const manual=screen.getByText('Все подходы').closest('details')!
  expect(manual.open).toBe(false)
  const weight=screen.getByLabelText('Вес следующего подхода, кг') as HTMLInputElement
  expect(weight.value).toBe('')
  expect(weight.closest('.session-dock')?.contains(manual)).toBe(false)
  const confirm=screen.getByRole('button',{name:'Отметить подход 1: 6 повт.'})
  fireEvent.click(confirm)
  expect(screen.getByText(/Укажи фактический рабочий вес/)).toBeTruthy()
  expect(savedBodies()).toEqual([])
  fireEvent.change(weight,{target:{value:'72,5'}})
  expect(confirm.textContent).not.toContain('кг')
  expect(confirm.getAttribute('aria-label')).not.toContain('кг')
  fireEvent.click(confirm)
  await waitFor(()=>expect(savedBodies()).toEqual([{exercise_id:7,set_number:1,reps:6,weight_kg:72.5}]))
})

test.each([
  {name:'Отжимания от пола',source_id:'Pushups',is_bodyweight:true,unit:undefined},
  {name:'Подтягивания с резинкой',source_id:'Band_Assisted_Pull-Up',is_bodyweight:true,unit:undefined},
  {name:'Планка с отягощением',source_id:'Weighted_Plank',is_bodyweight:false,unit:'seconds' as const},
])('no compact weight input on bodyweight, assistance or timed movement: $name', e=>{
  const standard:Program={...program,days:[{id:11,day_name:'Старт',day_order:0,exercises:[{exercise_id:7,sets:2,reps:'10',rest_seconds:30,notes:null,...e}]}]}
  render(<Workouts programs={[standard]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>)
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  expect(screen.queryByLabelText('Вес следующего подхода, кг')).toBeNull()
})

test('a standard weighted pull-up displays its additional load outside the set button',async()=>{
  const plan:Program={...program,days:[{id:11,day_name:'Тяга',day_order:0,exercises:[{exercise_id:7,name:'Подтягивания с весом',source_id:'Pullups',is_bodyweight:true,sets:2,reps:'5',rest_seconds:30,notes:null}]}]}
  render(<Workouts programs={[plan]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>)
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  const weight=screen.getByLabelText('Вес следующего подхода, кг')
  expect(weight.closest('label')?.textContent).toContain('Дополнительный вес')
  fireEvent.change(weight,{target:{value:'12,5'}})
  const confirm=screen.getByRole('button',{name:'Отметить подход 1: 5 повт.'})
  expect(confirm.textContent).not.toContain('кг')
  fireEvent.click(confirm)
  await waitFor(()=>expect(savedBodies()).toEqual([{exercise_id:7,set_number:1,reps:5,weight_kg:12.5}]))
})

test('the end of a rest counts 3, 2, 1 and chimes once',async()=>{
  const sounds=vi.spyOn(await import('./haptics'),'sound')
  const start=Date.now(),clock=vi.spyOn(Date,'now').mockReturnValue(start)
  show()
  fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}))
  fireEvent.click(screen.getByRole('button',{name:'Засечь время'}))
  clock.mockReturnValue(start+30000)
  fireEvent.click(screen.getByRole('button',{name:'Завершить подход'}))
  await waitFor(()=>expect(screen.getByRole('group',{name:'Управление отдыхом'})).toBeTruthy())
  const kinds=()=>sounds.mock.calls.map(([kind])=>kind).filter(kind=>kind!=='click')
  const seconds=program.days[0].exercises[0].rest_seconds
  for(const [left,heard] of [[10,[]],[2.9,['tick']],[1.9,['tick','tick']],[0.9,['tick','tick','tick']],[-0.1,['tick','tick','tick','chime']]] as [number,string[]][]){
    clock.mockReturnValue(start+30000+(seconds-left)*1000)
    await waitFor(()=>expect(kinds()).toEqual(heard),{timeout:2000})
    await new Promise(done=>setTimeout(done,600)) // two more ticks of the interval add nothing
    expect(kinds()).toEqual(heard)
  }
  sounds.mockRestore();clock.mockRestore()
})
