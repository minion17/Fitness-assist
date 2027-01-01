import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Workouts from './Workouts'
import type { Program } from './types'

afterEach(()=>{cleanup();sessionStorage.clear()})
const makeProgram = (id: number, name: string, level: string): Program => ({ id, name, level, goal: '', days_per_week: 2, description: null, days: [{ id, day_name: 'День 1', day_order: 1, exercises: [] }] })

test('готовые программы сгруппированы по уровню и доступны для просмотра', () => {
  const select = vi.fn()
  render(<Workouts programs={[makeProgram(1, 'Дом', 'beginner'), makeProgram(2, 'Гиря', 'intermediate'), makeProgram(3, 'Неизвестная', 'other')]} logs={[]} programId={null} onSelectProgram={select} canEdit={false} onChanged={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Программы' }))
  for (const title of ['Для новичков', 'Средний уровень', 'Другие программы']) expect(screen.getByText(title)).toBeTruthy()
  expect(screen.queryByText('Для опытных')).toBeNull() // no programs of that level: no empty row
  expect(screen.queryByText('Дом')).toBeNull()
  expect(screen.queryByText('Гиря')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Средний уровень'}))
  expect(screen.getByRole('heading',{name:'Средний уровень'})).toBeTruthy()
  expect(screen.getByText('Гиря')).toBeTruthy()
  expect(screen.queryByText('Дом')).toBeNull()
  expect(screen.queryByText('Другие программы')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Назад'}))
  fireEvent.click(screen.getByRole('button',{name:'Для новичков'}))
  expect(screen.getByText('Дом')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Посмотреть тренировки' }))
  fireEvent.click(screen.getByRole('button',{name:'Назад'}))
  expect(screen.getByRole('heading',{name:'Для новичков'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Посмотреть тренировки' }))
  expect(screen.getByText('День 1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать программу' }))
  expect(select).toHaveBeenCalledWith(1)
})


test('without a confirmed recommendation, only equipment-free demo starter is suggested', () => {
  const select = vi.fn()
  render(<Workouts programs={[makeProgram(1, 'Гиря · всё тело', 'beginner'), makeProgram(2, 'Тренажёрный зал · всё тело', 'beginner'), makeProgram(3, 'Домашняя тренировка (без инвентаря)', 'beginner')]} logs={[]} programId={null} onSelectProgram={select} canEdit={false} onChanged={() => {}} />)
  const picks = screen.getByRole('region', { name: 'С чего начать' })
  expect(within(picks).getAllByRole('button')).toHaveLength(1)
  expect(within(picks).queryByText('Гиря')).toBeNull()
  expect(within(picks).queryByText('Тренажёрный зал')).toBeNull()
  fireEvent.click(within(picks).getByRole('button', { name: /Домашняя тренировка/ }))
  expect(select).not.toHaveBeenCalled()
  expect(screen.getByText('День 1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  expect(select).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
  fireEvent.click(within(screen.getByRole('region', { name: 'С чего начать' })).getByRole('button', { name: /Домашняя тренировка/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать программу' }))
  expect(select).toHaveBeenCalledExactlyOnceWith(3)
})

test('saved adaptive program carries its rationale and limitations in the existing trainer menu',()=>{
  const p:Program={...makeProgram(4,'Мой план','beginner'),goal:'nextly_adaptive_v1',description:'Силовые упражнения с запасом.',
    training_context:{origin:'verified_preview',request:{goal:'maintain',priority:'none',equipment:[]},
      quality:{status:'limited',sets_per_rotation:{press:4},limitations:[{code:'missing_pull',message:'Нет доступной тяги спины.'}]}}}
  render(<Workouts programs={[p]} logs={[]} programId={p.id} onSelectProgram={vi.fn()} canEdit={false} onChanged={()=>{}} />)
  fireEvent.click(screen.getByRole('button',{name:'О программе'}))
  const dialog=screen.getByRole('dialog',{name:'О программе'})
  expect(within(dialog).getByText('Силовые упражнения с запасом.')).toBeTruthy()
  expect(within(dialog).getByText('Нет доступной тяги спины.')).toBeTruthy()
})


test('program passport shows actual goals and every round with expandable workouts',()=>{
  const p:Program={...makeProgram(4,'Жим и набор мышц','intermediate'),goal:'nextly_adaptive_v1',description:'Силовой и объёмный дни.',is_personal:true,
    cycle:{weeks:4,completed_rounds:1,next_day_id:42,completed_by_day:{41:2,42:1}},
    days:[{id:41,day_name:'Жим · силовой',day_order:1,exercises:[{exercise_id:7,name:'Жим лёжа',sets:3,reps:'4-6',rest_seconds:180,notes:null}]},{id:42,day_name:'Жим · объём',day_order:2,exercises:[{exercise_id:7,name:'Жим лёжа',sets:2,reps:'6-8',rest_seconds:120,notes:null}]}],
    training_context:{origin:'verified_preview',request:{goal:'gain_muscle',priority:'bench',equipment:['Штанга']},session_minutes:45}}
  render(<Workouts programs={[p]} logs={[]} programId={p.id} onSelectProgram={vi.fn()} canEdit={false} onChanged={()=>{}} />)
  fireEvent.click(screen.getByRole('button',{name:'О программе'}))
  const dialog=screen.getByRole('dialog',{name:'О программе'})
  expect(within(dialog).getByText('Набрать мышцы')).toBeTruthy()
  expect(within(dialog).getByText('Увеличить жим')).toBeTruthy()
  expect(within(dialog).getByText('Силовой и объёмный дни.')).toBeTruthy()
  const round=within(dialog).getByLabelText('Проход программы 2').closest('details')!
  expect(round.open).toBe(true)
  expect(within(round).getByText('Жим · силовой')).toBeTruthy()
  expect(within(round).getByText('Жим · объём')).toBeTruthy()
  expect(within(round).getByText('Выполнено')).toBeTruthy()
  expect(within(round).getByText('Следующая')).toBeTruthy()
  expect(within(dialog).getByLabelText('Проход программы 4')).toBeTruthy()
})

test('catalog search finds programs by name and shows only matching groups without selecting',()=>{
 const select=vi.fn()
 const a=makeProgram(1,'Гиря · всё тело','beginner')
 const b={...makeProgram(2,'Дом · без оборудования','intermediate'),description:'Не нужна гиря'}
 const personal={...makeProgram(3,'Мой сплит','intermediate'),is_personal:true}
 render(<Workouts programs={[a,b,personal]} logs={[]} programId={3} onSelectProgram={select} canEdit={false} onChanged={()=>{}} />)
 fireEvent.click(screen.getByRole('button',{name:'Меню тренера'}))
 fireEvent.click(screen.getByRole('button',{name:'Другие программы'}))
 const search=screen.getByRole('searchbox',{name:'Поиск программ'})
 fireEvent.change(search,{target:{value:'гиря'}})
 expect(screen.getByText('Гиря')).toBeTruthy()
 expect(screen.queryByText('Средний уровень')).toBeNull()
 expect(screen.queryByText('Мой сплит')).toBeNull()
 expect(select).not.toHaveBeenCalled()
 fireEvent.change(search,{target:{value:'нет такой'}})
 expect(screen.getByText('Ничего не найдено')).toBeTruthy()
 fireEvent.change(search,{target:{value:''}})
 expect(screen.getByText('Мой сплит')).toBeTruthy()
})

test('poster lists real training frequency and does not claim a fixed duration for unknown programs',()=>{
 const p=makeProgram(1,'Турник · первые подтягивания','beginner')
 render(<Workouts programs={[p]} logs={[]} programId={null} onSelectProgram={vi.fn()} canEdit={false} onChanged={()=>{}} />)
 fireEvent.click(screen.getByRole('button',{name:'Программы'}))
 fireEvent.click(screen.getByRole('button',{name:'Для новичков'}))
 expect(screen.getByText('2 тренировки в неделю')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Посмотреть тренировки'}))
 expect(screen.getByRole('heading',{name:p.name})).toBeTruthy()
 expect(screen.queryByText(/6 недель/)).toBeNull()
 expect(screen.getByText('2 тренировки в неделю')).toBeTruthy()
})

test('coach workspace orders goals before plan days, builder and catalogue; back restores the workout',()=>{
 const p={...makeProgram(4,'Мой план','beginner'),days:[{id:41,day_name:'А',day_order:1,exercises:[]},{id:42,day_name:'Б',day_order:2,exercises:[]}]}
 const select=vi.fn()
 render(<Workouts programs={[p]} logs={[]} programId={4} onSelectProgram={select} canEdit onChanged={()=>{}} profile={{sex:'male',goal:'maintenance',birth_year:1995,height_cm:180,weight_kg:80,activity:'moderate'}}/>)
 fireEvent.click(screen.getByRole('button',{name:'Меню тренера'}))
 const menu=screen.getByRole('region',{name:'Твой тренер'})
 const labels=within(menu).getAllByRole('button').map(b=>b.getAttribute('aria-label')??b.textContent)
 expect(labels.indexOf('Мои цели')).toBeLessThan(labels.indexOf('Дни программы'))
 expect(labels.indexOf('Дни программы')).toBeLessThan(labels.indexOf('Собрать тренировку'))
 expect(labels.indexOf('Собрать тренировку')).toBeLessThan(labels.indexOf('Другие программы'))
 for (const name of ['Мои цели','Дни программы','Собрать тренировку','Другие программы','Упражнения','Готовность мышц','История тренировок']) {
  expect(within(menu).getByRole('button',{name}).textContent).toBe(name)
 }
 expect(screen.queryByRole('button',{name:'Начать тренировку'})).toBeNull()
 fireEvent.click(within(menu).getByRole('button',{name:'Другие программы'}))
 expect(screen.getByRole('heading',{name:'Программы'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Назад'}))
 expect(screen.getByRole('region',{name:'Твой тренер'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Назад'}))
 expect(screen.getByRole('button',{name:'Начать тренировку'})).toBeTruthy()
 expect(select).not.toHaveBeenCalled()
})

test('module category is independent of skill level; Escape returns to the category list',()=>{
 const module={...makeProgram(5,'Модуль · Плечи','intermediate'),days_per_week:1}
 const regular=makeProgram(6,'Сплит','intermediate')
 render(<Workouts programs={[module,regular]} logs={[]} programId={null} onSelectProgram={vi.fn()} canEdit={false} onChanged={()=>{}} />)
 fireEvent.click(screen.getByRole('button',{name:'Программы'}))
 fireEvent.click(screen.getByRole('button',{name:'Отдельные тренировки и модули'}))
 expect(screen.getByRole('heading',{name:'Отдельные тренировки и модули'})).toBeTruthy()
 expect(screen.getByText(module.name)).toBeTruthy()
 expect(screen.queryByText(regular.name)).toBeNull()
 fireEvent.keyDown(window,{key:'Escape'})
 expect(screen.getByRole('heading',{name:'Программы'})).toBeTruthy()
})

test('start screen does not present a generic recommendation as personalized for an incomplete profile',()=>{
 const p=makeProgram(3,'Домашняя тренировка (без инвентаря)','beginner')
 const select=vi.fn()
 render(<Workouts programs={[p]} logs={[]} programId={null} onSelectProgram={select} canEdit onChanged={()=>{}} profile={{sex:'male',goal:'maintenance',birth_year:1995,height_cm:180,weight_kg:80,activity:'moderate'}} recommended={{program_id:3,score:50,reasons:['цель программы соответствует твоей цели']}}/>)
 expect(screen.queryByText('Домашняя тренировка (без инвентаря)')).toBeNull()
 expect(screen.getByRole('button',{name:'Программы'})).toBeTruthy()
 expect(screen.getByRole('button',{name:'Персональная'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Персональная'}))
 expect(screen.getByRole('button',{name:'Создать персональную программу'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Готовые'}))
 fireEvent.click(screen.getByRole('button',{name:'Программы'}))
 fireEvent.click(screen.getByRole('button',{name:'Для новичков'}))
 expect(screen.getByText(p.name)).toBeTruthy()
 expect(screen.queryByText(/Подходит тебе/)).toBeNull()
 expect(select).not.toHaveBeenCalled()
})

test('start screen shows a reviewed suggestion for a completed questionnaire without activating it',()=>{
 const p=makeProgram(3,'Домашняя тренировка (без инвентаря)','beginner')
 const select=vi.fn()
 render(<Workouts programs={[p]} logs={[]} programId={null} onSelectProgram={select} canEdit onChanged={()=>{}} profile={{sex:'male',goal:'maintenance',birth_year:1995,height_cm:180,weight_kg:80,activity:'moderate',experience:'beginner',place:'home',equipment:[],sessions_per_week:2,session_minutes:45}} recommended={{program_id:3,score:100,reasons:['всё оборудование у тебя есть']}}/>)
 const picks=screen.getByRole('region',{name:'По твоей анкете'})
 fireEvent.click(within(picks).getByRole('button',{name:/Домашняя тренировка/}))
 expect(screen.getByRole('heading',{name:p.name})).toBeTruthy()
 expect(select).not.toHaveBeenCalled()
})

test('passport shows actual different set prescriptions across phases, not repeated template',async()=>{
 const p:Program={...makeProgram(4,'Фазы','advanced'),goal:'nextly_adaptive_v1',is_personal:true,cycle:{weeks:4,completed_rounds:0,next_day_id:41,completed_by_day:{41:0}},days:[{id:41,day_name:'Силовая',day_order:1,planned_round:1,exercises:[{exercise_id:7,name:'Жим лёжа',sets:2,reps:'6-8',rest_seconds:180,notes:null}]}]}
 const withSets=(sets:number)=>p.days.map(d=>({...d,exercises:d.exercises.map(e=>({...e,sets}))}))
 p.phase_prescriptions=[{from_round:1,to_round:1,kind:'calibrate',label:'Калибровка',description:'Старт',set_delta:-1,days:withSets(2)},{from_round:2,to_round:3,kind:'build',label:'Рабочая фаза',description:'Работа',set_delta:0,days:withSets(3)},{from_round:4,to_round:4,kind:'review',label:'Облегчённый круг',description:'Проверка',set_delta:-1,days:withSets(2)}]
 render(<Workouts programs={[p]} logs={[]} programId={p.id} onSelectProgram={vi.fn()} canEdit={false} onChanged={()=>{}} />)
 fireEvent.click(screen.getByRole('button',{name:'О программе'}))
 const dialog=screen.getByRole('dialog',{name:'О программе'})
 const round1=within(dialog).getByLabelText('Проход программы 1').closest('details')!,round2=within(dialog).getByLabelText('Проход программы 2').closest('details')!
 expect(within(round1).getByText('Подбираем нагрузку')).toBeTruthy();expect(within(round2).getByText('Постепенно развиваемся')).toBeTruthy()
 const openDay=(r:Element)=>{const day=r.querySelector('.passport-day') as HTMLDetailsElement;day.open=true;fireEvent(day,new Event('toggle'))}
 openDay(round1);openDay(round2)
 expect(await within(round1).findByText(/2 × 6[–-]8/)).toBeTruthy()
 expect(await within(round2).findByText(/3 × 6[–-]8/)).toBeTruthy()
})

test('streetlifting stock picker exposes prerequisite before selection and keeps it outside starter suggestions',async()=>{
 const {demoPrograms}=await import('./demoPrograms')
 const p=demoPrograms.find(p=>p.name==='Стритлифтинг · силовой блок')!
 const select=vi.fn()
 render(<Workouts programs={[p]} logs={[]} programId={null} onSelectProgram={select} canEdit={false} onChanged={()=>{}}/>)
 expect(screen.queryByRole('region',{name:'С чего начать'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Программы'}))
 fireEvent.click(screen.getByRole('button',{name:'Для опытных'}))
 fireEvent.click(screen.getByRole('button',{name:'Посмотреть тренировки'}))
 expect(screen.getByText(/не менее 10 строгих подтягиваний/)).toBeTruthy()
 expect(screen.getByText(/пояс для отягощений/)).toBeTruthy()
 expect(screen.getAllByText(/доп. вес вручную/)).toHaveLength(4)
 expect(select).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'Выбрать программу'}))
 expect(select).toHaveBeenCalledWith(p.id)
})

test('a ready program with no personal goal opens the contextual subscription directly and returns to the passport',async()=>{
 const p=makeProgram(1,'PPL','intermediate')
 render(<Workouts programs={[p]} logs={[]} programId={1} onSelectProgram={vi.fn()} canEdit={false} onChanged={()=>{}}/>)
 fireEvent.click(screen.getByRole('button',{name:'О программе'}))
 fireEvent.click(within(screen.getByRole('dialog',{name:'О программе'})).getByRole('button',{name:/Задать цель/}))
 expect(await screen.findByRole('region',{name:'Подписка NEXTLY PRO'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Назад к программе'}))
 expect(within(screen.getByRole('dialog',{name:'О программе'})).getByRole('button',{name:/Задать цель/})).toBeTruthy()
})

test('a selected ready program has a contextual personal-plan entry and returns from PRO',async()=>{
 const p=makeProgram(1,'PPL','intermediate')
 render(<Workouts programs={[p]} logs={[]} programId={1} onSelectProgram={vi.fn()} canEdit={false} onChanged={()=>{}}/>)
 fireEvent.click(screen.getByRole('button',{name:'Моя персональная программа'}))
 expect(await screen.findByRole('region',{name:'Подписка NEXTLY PRO'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Назад к программе'}))
 expect(screen.getByRole('button',{name:'Моя персональная программа'})).toBeTruthy()
})
