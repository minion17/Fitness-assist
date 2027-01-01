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
