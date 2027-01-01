import { cleanup,fireEvent,render,screen,waitFor,within } from '@testing-library/react'
import { afterEach,beforeEach,expect,test,vi } from 'vitest'
import Workouts from './Workouts'
import PastWorkout from './PastWorkout'
import { api } from './telegram'
import type { Program,WorkoutLog } from './types'
vi.mock('./telegram',async original=>({...await original<typeof import('./telegram')>(),api:vi.fn(),tgUser:{id:902}}))
vi.mock('./trainingToday',()=>({trainingToday:async()=>null}))
const apiMock=vi.mocked(api)
const program:Program={id:1,name:'Мой план',goal:'custom',level:'beginner',days_per_week:1,description:null,days:[{id:11,day_name:'Жим · силовой',day_order:0,exercises:[
 {exercise_id:7,name:'Жим штанги лежа',sets:2,reps:'6',rest_seconds:60,planned_weights:[41,41],notes:null},
 {exercise_id:8,name:'Отжимания от пола',sets:1,reps:'8',rest_seconds:0,is_bodyweight:true,notes:null},
]}]}
const log:WorkoutLog={id:99,title:'Жим · силовой',program_day_id:11,started_at:'2027-01-01T10:00:00Z',completed_at:'2027-01-01T10:05:00Z',sets:3}
const records=[{id:1,name:'Жим штанги лежа',set_number:1,reps:6,duration_seconds:null,weight_kg:41},{id:2,name:'Жим штанги лежа',set_number:2,reps:7,duration_seconds:null,weight_kg:41},{id:3,name:'Уникальное движение',set_number:1,reps:8,duration_seconds:null,weight_kg:0}]
const show=(logs:WorkoutLog[] = [])=>render(<Workouts programs={[program]} logs={logs} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}} onMinimize={()=>{}}/>)
beforeEach(()=>{localStorage.clear();let id=200;apiMock.mockReset();apiMock.mockImplementation(async url=>url.startsWith('/api/exercises/last')?{}:url==='/api/workout-logs'?{id:99}:url.endsWith('/sets')?{id:++id}:url.endsWith('/complete')?{xp_awarded:0}:url==='/api/workout-logs/99'?{sets:records}:null)})
afterEach(()=>{cleanup();vi.restoreAllMocks()})
test('all-exercise view saves partial actual sets only after explicit confirmation; cancel leaves session intact',async()=>{
 const clock=vi.spyOn(Date,'now');const started=Date.now();clock.mockReturnValue(started)
 show();fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}));fireEvent.click(screen.getByRole('button',{name:'Все упражнения'}))
 fireEvent.click(screen.getAllByRole('button',{name:'Сохранить подход 1'})[0]);await waitFor(()=>expect(screen.getAllByRole('button',{name:'Сохранить подход 1'})[0].getAttribute('aria-pressed')).toBe('true'))
 const action=screen.getByRole('button',{name:'Завершить тренировку'});fireEvent.click(action)
 const confirm=screen.getByRole('dialog',{name:'Завершить тренировку?'});expect(confirm.textContent).toContain('1 из 3')
 fireEvent.click(within(confirm).getByRole('button',{name:'Продолжить тренировку'}));expect(apiMock.mock.calls.filter(([url])=>url.endsWith('/complete'))).toHaveLength(0)
 clock.mockReturnValue(started+5*60_000);fireEvent.click(action);fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Завершить'}))
 expect(await screen.findByText('Выполнено 1 из 3 подходов')).toBeTruthy();expect(apiMock.mock.calls.filter(([url])=>url.endsWith('/sets'))).toHaveLength(1)
 expect(apiMock.mock.calls.filter(([url])=>url.endsWith('/complete'))).toHaveLength(1)
 expect(JSON.parse(apiMock.mock.calls.find(([u])=>u.endsWith('/complete'))![1]!.body as string).completed_at).toBe(new Date(started+5*60_000).toISOString())
})
test('all-exercise view persists across minimize; a full session waits for finish tap',async()=>{
 const view=show();fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}));fireEvent.click(screen.getByRole('button',{name:'Все упражнения'}));view.unmount();show()
 expect(screen.getByRole('button',{name:'По одному'})).toBeTruthy()
 for(const name of ['Жим штанги лежа','Отжимания от пола']){const card=screen.getByText(name,{selector:'.session-heading-copy .row-title'}).closest('section')!;for(const button of within(card).getAllByRole('button',{name:/Сохранить подход/})){fireEvent.click(button);await waitFor(()=>expect(button.getAttribute('aria-pressed')).toBe('true'))}}
 expect(screen.queryByRole('article',{name:'Постер тренировки'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Завершить тренировку'}));expect(await screen.findByText('Выполнено 3 из 3 подходов')).toBeTruthy()
 expect(apiMock.mock.calls.filter(([url])=>url.endsWith('/complete'))).toHaveLength(1)
})
test('history opens full page then detail groups actual exercise sets and marks only known muscles',async()=>{
 show([log]);fireEvent.click(screen.getByRole('button',{name:'Меню тренера'}));fireEvent.click(screen.getByRole('button',{name:'История тренировок'}))
 const history=screen.getByRole('region',{name:'История тренировок'});expect(screen.queryByRole('dialog')).toBeNull()
 fireEvent.click(within(history).getByRole('button',{name:/Жим · силовой/}));const detail=screen.getByRole('region',{name:'Выполненная тренировка'})
 expect(await within(detail).findByRole('img',{name:/Мышцы: Грудь/})).toBeTruthy()
 expect(within(detail).getAllByRole('heading',{name:'Жим штанги лежа'})).toHaveLength(1)
 expect(within(detail).getByText(/Не определены мышцы для 1 упражнения/)).toBeTruthy()
 expect(within(detail).getByText(/533/)).toBeTruthy()
 fireEvent.click(within(detail).getByRole('button',{name:'Назад к истории'}));expect(screen.getByRole('region',{name:'История тренировок'})).toBeTruthy()
})
test('next workout opens full plan page with muscle map and start/back actions',()=>{
 show();fireEvent.click(screen.getByRole('button',{name:'О тренировке: Жим · силовой'}));expect(screen.queryByRole('dialog')).toBeNull()
 const plan=screen.getByRole('region',{name:'О тренировке'});expect(within(plan).getByRole('img',{name:/Мышцы:/})).toBeTruthy();expect(within(plan).getByRole('button',{name:'Начать тренировку'})).toBeTruthy()
 fireEvent.click(within(plan).getByRole('button',{name:'Назад к тренировкам'}));expect(screen.getByRole('button',{name:'О тренировке: Жим · силовой'})).toBeTruthy()
})
test('retrospective workout never fabricates a default start or duration and shares a manually timed poster',async()=>{
 apiMock.mockResolvedValue({xp_awarded:0,xp_note:null,tip:null});render(<PastWorkout program={program} dayId={11} onDone={()=>{}} onClose={()=>{}}/>)
 expect((screen.getByLabelText('Начало') as HTMLInputElement).value).toBe('');expect((screen.getByLabelText('Минут') as HTMLInputElement).value).toBe('')
 const save=screen.getByRole('button',{name:/Сохранить ·/});expect(save.hasAttribute('disabled')).toBe(true)
 fireEvent.click(screen.getByRole('radio',{name:'Вчера'}));fireEvent.change(screen.getByLabelText('Начало'),{target:{value:'13:00'}});fireEvent.change(screen.getByLabelText('Минут'),{target:{value:'45'}});fireEvent.click(save)
 expect(await screen.findByRole('article',{name:'Постер тренировки'})).toBeTruthy();expect(screen.getByText('45')).toBeTruthy();expect(screen.getByText(/Время указано вручную/)).toBeTruthy()
 expect(JSON.parse(apiMock.mock.calls.find(([u])=>u==='/api/workout-logs/past')![1]!.body as string)).toMatchObject({start:'13:00',minutes:45})
})

test('schedule controls live in workout information, not the next workout card',async()=>{
 const assigned:Program={...program,schedule:{kind:'weekly',weekdays:[0,2],next_date:'2027-01-01',assignment:{status:'due',due_date:'2027-01-01',next_date:'2027-01-04',day_id:11,round:1,events:[]}}}
 render(<Workouts programs={[assigned]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>)
 expect(screen.queryByRole('region',{name:'Назначение тренировки'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'О тренировке: Жим · силовой'}))
 const info=screen.getByRole('region',{name:'О тренировке'})
 expect(within(info).getByRole('button',{name:'Перенести на следующую дату'})).toBeTruthy()
 expect(within(info).getByRole('button',{name:'Отметить пропуск даты'})).toBeTruthy()
})

test('manual exercise notes without a technique asset remain accessible and explicit pain warning visible',()=>{
 const custom:Program={...program,days:[{...program.days[0],exercises:[{exercise_id:1920,name:'Уникальное движение для теста',sets:2,reps:'6',rest_seconds:60,notes:'Начни с знакомой нагрузки. При резкой боли остановись.'}]}]}
 render(<Workouts programs={[custom]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>);fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}));expect(screen.queryByText('Подсказка по нагрузке')).toBeNull();expect(screen.getByText('При резкой боли остановись.')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Рекомендации Уникальное движение для теста'}));expect(screen.getByText('Начни с знакомой нагрузки. При резкой боли остановись.')).toBeTruthy()
})
test('current adaptive safety warning survives after starting without previous workout records',async()=>{
 const warning='Условия изменились. Автоматическую нагрузку не назначаем.';const adaptive:Program={...program,goal:'nextly_adaptive_v1'}
 apiMock.mockImplementation(async url=>url.endsWith('/feedback')?[{exercise_id:7,code:'review_required',message:warning}]:url.startsWith('/api/exercises/last')?{}:null)
 render(<Workouts programs={[adaptive]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}}/>);expect(await screen.findByText(warning)).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}));expect(await screen.findByText(warning)).toBeTruthy();expect(screen.queryByText('Подсказка по нагрузке')).toBeNull()
})

test('resumed adaptive session checks fresh safety and preserves explicit edits while clearing prior automatic loads',async()=>{
 const adaptive:Program={...program,goal:'nextly_adaptive_v1'}
 let changed=false
 apiMock.mockImplementation(async url=>url.endsWith('/feedback')?(changed?[{exercise_id:7,code:'review_required',message:'Условия изменились. Автоматическую нагрузку не назначаем.',next_target:null}]:[{exercise_id:7,code:'ready',message:'Готов',next_target:{weight_kg:50,reps:[6,6]}}]):url.startsWith('/api/exercises/last')?{}:null)
 const renderAdaptive=()=>render(<Workouts programs={[adaptive]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}} onMinimize={()=>{}}/>)
 const view=renderAdaptive();fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}));fireEvent.click(screen.getByRole('button',{name:'Все упражнения'}))
 const first=screen.getByLabelText('Жим штанги лежа, подход 1, вес') as HTMLInputElement;const second=screen.getByLabelText('Жим штанги лежа, подход 2, вес') as HTMLInputElement
 await waitFor(()=>expect(first.value).toBe('50'));expect(second.value).toBe('50');fireEvent.change(second,{target:{value:'42'}})
 view.unmount();changed=true;renderAdaptive()
 expect(await screen.findByText('Условия изменились. Автоматическую нагрузку не назначаем.')).toBeTruthy()
 await waitFor(()=>expect((screen.getByLabelText('Жим штанги лежа, подход 1, вес') as HTMLInputElement).value).toBe(''))
 expect((screen.getByLabelText('Жим штанги лежа, подход 2, вес') as HTMLInputElement).value).toBe('42')
})

test('a manual record retains its UUID after uncertain retry without rounding invalid weights to zero',async()=>{
 let fail=true
 apiMock.mockImplementation(async url=>{if(url==='/api/workout-logs/past'&&fail){fail=false;throw new Error('Нет связи')}return {xp_awarded:0}})
 render(<PastWorkout program={program} dayId={11} onDone={()=>{}} onClose={()=>{}}/>)
 fireEvent.click(screen.getByRole('radio',{name:'Вчера'}));fireEvent.change(screen.getByLabelText('Начало'),{target:{value:'12:00'}});fireEvent.change(screen.getByLabelText('Минут'),{target:{value:'45'}})
 const weight=screen.getByLabelText('Жим штанги лежа, подход 1: вес');fireEvent.change(weight,{target:{value:'1..2'}});fireEvent.click(screen.getByRole('button',{name:/Сохранить ·/}))
 expect(apiMock).not.toHaveBeenCalled();expect(screen.getByRole('alert').textContent).toContain('Вес')
 fireEvent.change(weight,{target:{value:'40'}});fireEvent.click(screen.getByRole('button',{name:/Сохранить ·/}));await screen.findByText('Нет связи')
 fireEvent.click(screen.getByRole('button',{name:/Сохранить ·/}));expect(await screen.findByRole('article',{name:'Постер тренировки'})).toBeTruthy()
 const posts=apiMock.mock.calls.filter(([url])=>url==='/api/workout-logs/past');expect(posts).toHaveLength(2);expect(posts[0]).toEqual(posts[1]);expect(JSON.parse(posts[0][1]!.body as string).client_request_id).toMatch(/^[a-f0-9-]{36}$/)
})

test('manual extra sets are recorded outside the plan and removing a slot does not silently renumber it',async()=>{
 apiMock.mockResolvedValue({xp_awarded:0})
 const p:Program={...program,days:[{...program.days[0],exercises:[{...program.days[0].exercises[0],planned_item_id:701,sets:3,planned_weights:[41,42,43]}]}]}
 render(<PastWorkout program={p} dayId={11} onDone={()=>{}} onClose={()=>{}}/>)
 fireEvent.click(screen.getByRole('radio',{name:'Вчера'}));fireEvent.change(screen.getByLabelText('Начало'),{target:{value:'12:00'}});fireEvent.change(screen.getByLabelText('Минут'),{target:{value:'45'}})
 fireEvent.click(screen.getByRole('button',{name:'+ подход'}));fireEvent.click(screen.getAllByRole('button',{name:'Убрать подход'})[1]);fireEvent.click(screen.getByRole('button',{name:/Сохранить ·/}));await screen.findByRole('article',{name:'Постер тренировки'})
 const sets=JSON.parse(apiMock.mock.calls.find(([url])=>url==='/api/workout-logs/past')![1]!.body as string).sets
 expect(sets.map((x:{set_number:number})=>x.set_number)).toEqual([1,3,4]);expect(sets[1].planned_item_id).toBe(701);expect(sets[2]).not.toHaveProperty('planned_item_id')
})

test('partial finish from the one-exercise menu confirms just like the all-exercise view',async()=>{
 show();fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}));fireEvent.click(screen.getByRole('button',{name:'Сохранить подход 1'}));await screen.findByRole('group',{name:'Управление отдыхом'})
 fireEvent.click(screen.getByLabelText('Меню тренировки'));fireEvent.click(screen.getByRole('button',{name:'Завершить тренировку'}));const confirm=screen.getByRole('dialog',{name:'Завершить тренировку?'})
 expect(apiMock.mock.calls.some(([u])=>u.endsWith('/complete'))).toBe(false);fireEvent.click(within(confirm).getByRole('button',{name:'Продолжить тренировку'}));expect(screen.queryByRole('dialog')).toBeNull()
})

test('active workout resumes from its own plan even when a different program becomes selected',async()=>{
 const second:Program={...program,id:2,name:'Другая программа',days:[{...program.days[0],id:99,day_name:'Другой день',exercises:[{...program.days[0].exercises[0],exercise_id:88,name:'Другое движение'}]}]}
 const first=show();fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}));fireEvent.click(screen.getByRole('button',{name:'Все упражнения'}));fireEvent.click(screen.getAllByRole('button',{name:'Сохранить подход 1'})[0]);await waitFor(()=>expect(screen.getAllByRole('button',{name:'Сохранить подход 1'})[0].getAttribute('aria-pressed')).toBe('true'));first.unmount()
 render(<Workouts programs={[program,second]} logs={[]} programId={2} onSelectProgram={()=>{}} canEdit onChanged={()=>{}} onMinimize={()=>{}}/>);
 expect(screen.getByRole('button',{name:'По одному'})).toBeTruthy();expect(screen.getAllByRole('button',{name:'Сохранить подход 1'})[0].getAttribute('aria-pressed')).toBe('true');expect(screen.queryByText('Другое движение')).toBeNull()
})

test('an active workout is recovered when programs finish loading after the page',async()=>{
 const first=show();fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}));fireEvent.click(screen.getByRole('button',{name:'Все упражнения'}));first.unmount()
 const props={logs:[],programId:1,onSelectProgram:()=>{},canEdit:true,onChanged:()=>{}}
 const loading=render(<Workouts {...props} programs={null}/>);expect(screen.getByText('Загружаем программы…')).toBeTruthy();loading.rerender(<Workouts {...props} programs={[program]}/>);expect(await screen.findByRole('button',{name:'По одному'})).toBeTruthy()
})

test('phase update on another device cannot change the active workout prescription or saved planned round',async()=>{
 const old:Program={...program,goal:'nextly_adaptive_v1',days:[{...program.days[0],planned_round:1}]}
 const next:Program={...old,days:[{...old.days[0],planned_round:2,exercises:[{...old.days[0].exercises[0],sets:1,reps:'3',planned_weights:[90]}]}]}
 const props={logs:[],programId:1,onSelectProgram:()=>{},canEdit:true,onChanged:()=>{}}
 apiMock.mockImplementation(async url=>url.endsWith('/feedback')?[]:url.startsWith('/api/exercises/last')?{}:url==='/api/workout-logs'?{id:99}:url.endsWith('/sets')?{id:201}:null)
 const first=render(<Workouts {...props} programs={[old]}/>);fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}));fireEvent.click(screen.getByRole('button',{name:'Все упражнения'}));first.unmount()
 render(<Workouts {...props} programs={[next]}/>);expect(screen.getByText(/Сохраняем план, с которым ты начал занятие/)).toBeTruthy();expect(screen.getByLabelText('Жим штанги лежа, подход 2, повторы')).toBeTruthy();expect((screen.getByLabelText('Жим штанги лежа, подход 1, вес') as HTMLInputElement).value).toBe('41')
 fireEvent.click(screen.getAllByRole('button',{name:'Сохранить подход 1'})[0]);await waitFor(()=>expect(apiMock.mock.calls.some(([u])=>u.endsWith('/sets'))).toBe(true));const start=JSON.parse(apiMock.mock.calls.find(([u])=>u==='/api/workout-logs')![1]!.body as string);expect(start.planned_round).toBe(1)
})

test('does not unmount the player via minimize while a set save is in flight',async()=>{
 let resolve:(value:unknown)=>void=()=>{}
 apiMock.mockImplementation(async url=>url.startsWith('/api/exercises/last')?{}:url==='/api/workout-logs'?{id:99}:url.endsWith('/sets')?new Promise(r=>{resolve=r}):null)
 const minimize=vi.fn();render(<Workouts programs={[program]} logs={[]} programId={1} onSelectProgram={()=>{}} canEdit onChanged={()=>{}} onMinimize={minimize}/>);fireEvent.click(screen.getByRole('button',{name:'Начать тренировку'}));fireEvent.click(screen.getByRole('button',{name:'Сохранить подход 1'}));await waitFor(()=>expect(apiMock.mock.calls.some(([u])=>u.endsWith('/sets'))).toBe(true));fireEvent.click(screen.getByLabelText('Меню тренировки'));const action=screen.getByRole('button',{name:'Свернуть'});expect((action as HTMLButtonElement).disabled).toBe(true);fireEvent.click(action);expect(minimize).not.toHaveBeenCalled();resolve({id:201});await waitFor(()=>expect((screen.getByRole('button',{name:'Свернуть'}) as HTMLButtonElement).disabled).toBe(false))
})
