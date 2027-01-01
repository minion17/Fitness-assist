import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {ActivityJournal,compactLocalDateTime} from './ActivityJournal'
import {api,publicGet} from './telegram'
const identity=vi.hoisted(()=>({id:904}))
vi.mock('./telegram',()=>({tgUser:identity,api:vi.fn(),publicGet:vi.fn(),postJson:(body:unknown)=>({method:'POST',body:JSON.stringify(body)})}))
const catalog={cardio:[{id:'walking_outdoor',name:'Ходьба на улице',distance_optional:true,location:'outdoor',variants:[{code:'17190',met:3.8,label:'4,5–5,5 км/ч',source_url:'https://pacompendium.com/walking/'}],notes:''}],
  routines:[{id:'morning',name:'Зарядка',description:'Спокойное движение',duration_seconds:30,steps:[{exercise_source_id:'march',duration_seconds:30,name:'Ходьба на месте',description:'Мягко',notes:'Не спеши'}]}],routine_safety:'Прекрати при боли',calorie_note:'Только оценка'}
let records:Record<string,unknown>[]=[]
let fail=false
beforeEach(()=>{
  vi.stubGlobal('crypto',{randomUUID:()=> '3bc268a4-2301-4bb5-b303-6d3bcfde9f21'})
  vi.mocked(publicGet).mockResolvedValue(catalog)
  localStorage.clear();identity.id=904;records=[];fail=false
  vi.mocked(api).mockImplementation(async(_path,init)=>{
    if(!init)return {items:records,days:30,limited:false}
    if(init.method==='POST'){
      if(fail){fail=false;throw new Error('Нет связи')}
      const row={...JSON.parse(String(init.body)),gross_kcal:null,active_kcal:null,energy_estimated:false}
      records.push(row);return row
    }
    if(init.method==='DELETE'){records=[];return null}
    return null
  })
})
afterEach(()=>{cleanup();vi.clearAllMocks();vi.unstubAllGlobals();vi.useRealTimers()})
async function runForm() {
  render(<ActivityJournal canEdit onBack={vi.fn()}/>)
  await screen.findByText('Ходьба на улице')
  fireEvent.change(screen.getByLabelText('Активное время, мин'),{target:{value:'30'}})
  fireEvent.click(screen.getByRole('button',{name:'4 · Умеренно'}))
}
it('logs actual duration and effort without fake calorie or strength sets',async()=>{
  await runForm()
  fireEvent.click(screen.getByRole('button',{name:'Сохранить занятие'}))
  await screen.findByText('Запись сохранена')
  const post=vi.mocked(api).mock.calls.find(([,init])=>init?.method==='POST')!
  const body=JSON.parse(String(post[1]?.body))
  expect(body).toMatchObject({duration_seconds:1800,rpe:4,variant_code:null,weight_kg:null,age:null,session_type:'cardio'})
  expect(body).not.toHaveProperty('sets')
  expect(screen.getByText('30:00 · Умеренно (4/10)')).toBeTruthy()
})
it('retries the same request after uncertain failure and confirms delete',async()=>{
  await runForm();fail=true
  fireEvent.click(screen.getByRole('button',{name:'Сохранить занятие'}));await screen.findByText('Нет связи')
  fireEvent.click(screen.getByRole('button',{name:'Повторить отправку'}))
  await screen.findByText('Запись сохранена')
  const posts=vi.mocked(api).mock.calls.filter(([,init])=>init?.method==='POST')
  expect(posts).toHaveLength(2); expect(posts[0]).toEqual(posts[1])
  fireEvent.click(screen.getByRole('button',{name:'Удалить занятие'}))
  expect(records).toHaveLength(1)
  fireEvent.click(screen.getByRole('button',{name:'Удалить запись'}));await screen.findByText(/Запись удалена/)
  expect(records).toHaveLength(0)
  expect(screen.getByRole('button',{name:'Отменить удаление'})).toBeTruthy()
})
it('keeps recovery player separate and does not award completion without elapsed activity',async()=>{
  render(<ActivityJournal canEdit onBack={vi.fn()}/>)
  await screen.findByRole('button',{name:'Мобильность'})
  fireEvent.click(screen.getByRole('button',{name:'Мобильность'}))
  fireEvent.click(screen.getByRole('button',{name:/Зарядка/}))
  expect(screen.getByRole('heading',{name:'Ходьба на месте'})).toBeTruthy()
  expect((screen.getByRole('button',{name:/Завершить и записать/}) as HTMLButtonElement).disabled).toBe(true)
  expect(vi.mocked(api).mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0)
})

it('records only elapsed routine seconds rather than the prescribed target',async()=>{
  render(<ActivityJournal canEdit onBack={vi.fn()}/>)
  await screen.findByRole('button',{name:'Мобильность'})
  fireEvent.click(screen.getByRole('button',{name:'Мобильность'}))
  fireEvent.click(screen.getByRole('button',{name:/Зарядка/}))
  vi.useFakeTimers({toFake:['setInterval','clearInterval','performance','Date']})
  fireEvent.click(screen.getByRole('button',{name:'Начать'}))
  await import('@testing-library/react').then(({act})=>act(()=>{vi.advanceTimersByTime(3100)}))
  fireEvent.click(screen.getByRole('button',{name:'Пауза'}))
  await import('@testing-library/react').then(({act})=>act(()=>{vi.advanceTimersByTime(5000)}))
  fireEvent.click(screen.getByRole('button',{name:'Завершить и записать 0:03'}))
  expect(JSON.parse(String(vi.mocked(api).mock.calls.find(([,init])=>init?.method==='POST')![1]?.body)))
    .toMatchObject({duration_seconds:3,session_type:'mobility_recovery',activity_id:'morning',rpe:null,variant_code:null})
})

it('uses a custom activity picker, optional pause timing and ten effort buttons',async()=>{
 render(<ActivityJournal canEdit onBack={vi.fn()}/>)
 await screen.findByRole('button',{name:'Выбрать активность'})
 fireEvent.click(screen.getByRole('button',{name:'Выбрать активность'}))
 expect(screen.getByRole('button',{name:'Ходьба на улице'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Ходьба на улице'}))
 expect(screen.getByRole('group',{name:'Как ощущалась нагрузка?'})).toBeTruthy()
 expect(screen.getByRole('button',{name:'10 · Тяжело'})).toBeTruthy()
 expect(screen.queryByLabelText('Дата и время начала')).toBeNull()
 fireEvent.click(screen.getByRole('switch',{name:'Были паузы?'}))
 expect(screen.getByLabelText('Дата и время начала')).toBeTruthy()
 fireEvent.click(screen.getByRole('switch',{name:'Были паузы?'}))
 expect(screen.queryByLabelText('Дата и время начала')).toBeNull()
})

it('uses actual cardio stopwatch seconds without posting until explicit save',async()=>{
 render(<ActivityJournal canEdit onBack={vi.fn()}/>)
 await screen.findByRole('button',{name:'Выбрать активность'})
 fireEvent.click(screen.getByRole('button',{name:/Секундомер/}))
 vi.useFakeTimers({toFake:['setInterval','clearInterval','performance','Date']})
 fireEvent.click(screen.getByRole('button',{name:'Начать'}))
 await import('@testing-library/react').then(({act})=>act(()=>{vi.advanceTimersByTime(3100)}))
 fireEvent.click(screen.getByRole('button',{name:'Пауза'}))
 await import('@testing-library/react').then(({act})=>act(()=>{vi.advanceTimersByTime(4000)}))
 expect(screen.getByRole('timer').textContent).toBe('0:03')
 fireEvent.click(screen.getByRole('button',{name:'Внести время'}))
 expect((screen.getByLabelText('Активное время, мин') as HTMLInputElement).value).toBe('0.0500')
 expect(vi.mocked(api).mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0)
})

it('allows guests to inspect movement technique and a stopwatch, but cannot save',async()=>{
 render(<ActivityJournal canEdit={false} onBack={vi.fn()}/>)
 await screen.findByRole('button',{name:'Выбрать активность'})
 fireEvent.click(screen.getByRole('button',{name:/Секундомер/}))
 expect((screen.getByRole('button',{name:'Начать'}) as HTMLButtonElement).disabled).toBe(false)
 expect((screen.getByRole('button',{name:'Сохранить занятие'}) as HTMLButtonElement).disabled).toBe(true)
 fireEvent.click(screen.getByRole('button',{name:'Мобильность'}))
 fireEvent.click(screen.getByRole('button',{name:/Зарядка/}))
 expect(screen.getByText('Демонстрация готовится')).toBeTruthy()
 expect(screen.getByText('Техника выполнения')).toBeTruthy()
 expect(screen.getByText('Порядок движений')).toBeTruthy()
 expect(screen.queryByText('Подробная техника')).toBeNull()
 expect((screen.getByRole('button',{name:/Завершить и записать/}) as HTMLButtonElement).disabled).toBe(true)
 expect(vi.mocked(api).mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0)
})

it('keeps the local timestamp and exact seconds while displaying a Russian compact date',async()=>{
 expect(compactLocalDateTime('2026-12-31T19:45:59')).toBe('31.12.26 19:45')
 expect(compactLocalDateTime('2026-01-01T00:05')).toBe('01.01.26 00:05')
 expect(compactLocalDateTime('')).toBe('дд.мм.гг чч:мм')
 render(<ActivityJournal canEdit onBack={vi.fn()}/>)
 await screen.findByRole('button',{name:'Выбрать активность'})
 const end=screen.getByLabelText('Дата и время завершения') as HTMLInputElement
 fireEvent.change(end,{target:{value:'2026-12-31T19:45:59'}})
 expect(end.value).toBe('2026-12-31T19:45:59')
 expect(screen.getByText('31.12.26 19:45')).toBeTruthy()
 expect(end.type).toBe('datetime-local')
 fireEvent.click(screen.getByRole('switch',{name:'Были паузы?'}))
 const start=screen.getByLabelText('Дата и время начала') as HTMLInputElement
 fireEvent.change(start,{target:{value:'2026-12-31T19:44:58'}})
 expect(start.value).toBe('2026-12-31T19:44:58')
 expect(screen.getByText('31.12.26 19:44')).toBeTruthy()
})

it('requires explicit equipment readiness for an exercise complex and uses curated technique only',async()=>{
 vi.mocked(publicGet).mockResolvedValue({...catalog,routines:[...catalog.routines,{
   id:'foam_roller',name:'Ролик · ноги',description:'Спокойное движение',duration_seconds:60,equipment:['Ролик'],
   steps:[{exercise_source_id:'Calves-SMR',name:'Икры',duration_seconds:60,description:'Старая инструкция',notes:'Только мягкое давление, без суставов.',technique_override:'Опирайся на руки.'}]
 }]})
 render(<ActivityJournal canEdit onBack={vi.fn()}/>)
 await screen.findByRole('button',{name:'Мобильность'})
 fireEvent.click(screen.getByRole('button',{name:'Мобильность'}))
 fireEvent.click(screen.getByRole('button',{name:/Ролик · ноги/}))
 expect((screen.getByRole('button',{name:'Начать'}) as HTMLButtonElement).disabled).toBe(true)
 fireEvent.click(screen.getByRole('checkbox',{name:'У меня есть Ролик'}))
 expect((screen.getByRole('button',{name:'Начать'}) as HTMLButtonElement).disabled).toBe(false)
 fireEvent.click(screen.getByText('Техника выполнения'))
 expect(screen.getByText('Опирайся на руки.')).toBeTruthy()
 expect(screen.queryByText('Старая инструкция')).toBeNull()
})

it('keeps an uncertain activity request by owner across closing the page and retries exactly the same payload',async()=>{
 await runForm();fail=true
 fireEvent.click(screen.getByRole('button',{name:'Сохранить занятие'}));await screen.findByText('Нет связи')
 cleanup();identity.id=905;render(<ActivityJournal canEdit onBack={vi.fn()}/>);await screen.findByText('Ходьба на улице');expect(screen.queryByRole('button',{name:'Повторить отправку'})).toBeNull()
 cleanup();identity.id=904;render(<ActivityJournal canEdit onBack={vi.fn()}/>);expect(await screen.findByRole('button',{name:'Повторить отправку'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Повторить отправку'}));await screen.findByText('Запись сохранена')
 const posts=vi.mocked(api).mock.calls.filter(([,init])=>init?.method==='POST');expect(posts).toHaveLength(2);expect(posts[0]).toEqual(posts[1]);expect(records).toHaveLength(1)
 cleanup();render(<ActivityJournal canEdit onBack={vi.fn()}/>);await screen.findByRole('button',{name:'Выбрать активность'});expect(screen.queryByRole('button',{name:'Повторить отправку'})).toBeNull()
})
it('does not discard the only retry identifier just because checking the server also failed',async()=>{
 await runForm();fail=true;fireEvent.click(screen.getByRole('button',{name:'Сохранить занятие'}));await screen.findByText('Нет связи')
 vi.mocked(api).mockRejectedValueOnce(new Error('Связь всё ещё отсутствует'))
 fireEvent.click(screen.getByRole('button',{name:'Проверить журнал и закрыть отправку'}));expect(await screen.findByText('Связь всё ещё отсутствует')).toBeTruthy()
 expect(screen.getByRole('button',{name:'Повторить отправку'})).toBeTruthy()
})

it('accepts verified existing activity or exact owner-scoped missing status, but not a proxy 404',async()=>{
 await runForm();fail=true;fireEvent.click(screen.getByRole('button',{name:'Сохранить занятие'}));await screen.findByText('Нет связи')
 const request=JSON.parse(String(vi.mocked(api).mock.calls.find(([,init])=>init?.method==='POST')![1]?.body))
 vi.mocked(api).mockRejectedValueOnce(Object.assign(new Error('Not Found'),{status:404}))
 fireEvent.click(screen.getByRole('button',{name:'Проверить журнал и закрыть отправку'}));await screen.findByText('Not Found');expect(screen.getByRole('button',{name:'Повторить отправку'})).toBeTruthy()
 vi.mocked(api).mockResolvedValueOnce({...request,active_kcal:null,gross_kcal:null,energy_estimated:false})
 fireEvent.click(screen.getByRole('button',{name:'Проверить журнал и закрыть отправку'}));await screen.findByText('Запись уже была сохранена');expect(screen.queryByRole('button',{name:'Повторить отправку'})).toBeNull()
 expect(vi.mocked(api).mock.calls.some(([path])=>path==='/api/activity-sessions/'+request.request_id)).toBe(true)
})
