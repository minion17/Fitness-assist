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
 expect(container.contains(screen.getByRole('dialog'))).toBe(false)
 const info = within(screen.getByRole('dialog'))
 expect(info.getByRole('img', {name: /Мышцы: Грудь/})).toBeTruthy()
 expect(info.queryByRole('heading', {name: day.day_name})).toBeNull()
 expect(info.queryByText(/мин/)).toBeNull()
 expect(info.getByText('Упражнения').nextElementSibling?.textContent).toBe('1')
 expect(screen.getByText('90 с')).toBeTruthy()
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
