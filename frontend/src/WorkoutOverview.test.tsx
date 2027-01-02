import { fireEvent,render,screen,cleanup,within } from '@testing-library/react'
import { afterEach,expect,test,vi } from 'vitest'
import WorkoutOverview from './WorkoutOverview'
import type { ProgramDay } from './types'
afterEach(cleanup)
const day:ProgramDay={id:1,day_order:3,day_name:'День 3: Все тело (Закрепление)',exercises:[{exercise_id:1,name:'Отжимания от пола',sets:3,reps:'12–15',rest_seconds:90,notes:'Плавное движение'}]}
test('explanation opens beside the workout title with actual rest and muscles',()=>{
 const {container} = render(<WorkoutOverview day={day} primary={['chest']} />)
 expect(screen.queryByRole('heading',{name:'Тренировки'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:`О тренировке: ${day.day_name}`}))
 expect(screen.queryByRole('dialog')).toBeNull()
 const page=screen.getByRole('region',{name:'О тренировке'})
 expect(container.contains(page)).toBe(true)
 const info = within(page)
 expect(info.getByRole('img', {name: /Мышцы: Грудь/})).toBeTruthy()
 expect(info.getByRole('heading', {name: day.day_name})).toBeTruthy()
 expect(info.getByText('минут')).toBeTruthy()
 expect(info.getByText('упражнений').previousElementSibling?.textContent).toBe('1')
 expect(screen.getByText('90 с')).toBeTruthy()
 fireEvent.click(info.getByText('Подсказки к подходам'))
 expect(screen.getByText(/Плавное движение/)).toBeTruthy()
 expect(screen.getByText(/Объём оценён/)).toBeTruthy()
})
test('logging an already completed workout is available inside the explanation',()=>{
 const record=vi.fn();render(<WorkoutOverview day={day} primary={[]} onRecord={record} />)
 expect(screen.queryByRole('button',{name:'Записать выполненную тренировку'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:`О тренировке: ${day.day_name}`}))
 fireEvent.click(screen.getByRole('button',{name:'Записать выполненную тренировку'}))
 expect(record).toHaveBeenCalledOnce()
 expect(screen.queryByRole('dialog')).toBeNull()
})
test('unspecified muscles and rest are not fabricated',()=>{
 render(<WorkoutOverview day={{...day,exercises:[]}} primary={[]} />)
 fireEvent.click(screen.getByRole('button',{name:`О тренировке: ${day.day_name}`}))
 expect(screen.getByText('Не указан')).toBeTruthy()
 expect(screen.getByText('Не указаны для этих упражнений')).toBeTruthy()
})
test('main muscles always get a bar, extra helpers go to a line of text',()=>{
 const shares=['quadriceps','calves','glutes','lower back','triceps','biceps','abdominals'].map((muscle,i)=>({muscle,percent:22-2*i}))
 render(<WorkoutOverview day={day} primary={['quadriceps','abdominals']} secondary={['calves']} shares={shares} unknown={1} />)
 fireEvent.click(screen.getByRole('button',{name:`О тренировке: ${day.day_name}`}))
 const names=[...document.querySelectorAll('.workout-shares li span')].map(e=>e.textContent)
 expect(names).toEqual(['Квадрицепс','Пресс','Икры','Ягодицы','Поясница','Трицепс'])
 expect(screen.getByText('Ещё помогают (12%): бицепс.')).toBeTruthy()
 expect(screen.getByText(/Без учёта 1 упражнения/)).toBeTruthy()
})
test('compact overview keeps the muscle image without captions and uses short inline units',()=>{
 const {container}=render(<WorkoutOverview day={day} primary={['chest','quadriceps']} />)
 const overview=container.querySelector('.workout-overview')!
 expect(within(overview as HTMLElement).getByRole('img',{name:/Мышцы: Грудь, Квадрицепс/})).toBeTruthy()
 expect(within(overview as HTMLElement).queryByText('спереди')).toBeNull()
 expect(within(overview as HTMLElement).queryByText('сзади')).toBeNull()
 expect(within(overview as HTMLElement).queryByText('Грудь, Квадрицепс')).toBeNull()
 const units=[...overview.querySelectorAll('.workout-numbers small')].map(el=>el.textContent)
 expect(units).toEqual(['мин','под.'])
})
