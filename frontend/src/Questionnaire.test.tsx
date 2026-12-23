import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, expect, test, vi} from 'vitest'
import Questionnaire from './Questionnaire'
import type {ProfileData} from './profile'

afterEach(cleanup)
beforeEach(()=>{localStorage.clear();window.scrollTo=()=>{}})
const base:ProfileData={sex:'male',birth_year:1995,height_cm:180,weight_kg:80,activity:'moderate',goal:'maintenance'}
const click=(name:string|RegExp)=>fireEvent.click(screen.getByRole('button',{name}))
const next=()=>click('Продолжить')
test('short main questionnaire does not require strength intake, equipment or schedule',async()=>{
 const save=vi.fn(async(_p:ProfileData)=>{})
 render(<Questionnaire initial={null} onSave={save}/> )
 click('Мужской'); fireEvent.change(screen.getByLabelText(/Год рождения/),{target:{value:'1995'}});fireEvent.change(screen.getByLabelText(/Рост/),{target:{value:'180'}});fireEvent.change(screen.getByLabelText(/Вес/),{target:{value:'80'}})
 next();click('Поддерживать форму');next()
 expect(screen.getByRole('alert').textContent).toContain('Желаемый вес')
 click('Текущий вес');expect(screen.getByText('Сейчас',{selector:'h3'})).toBeTruthy();expect(screen.getByText('Желаемая форма',{selector:'h3'})).toBeTruthy()
 next();click(/Умеренная/);next()
 expect(screen.getByRole('heading',{name:/Тренировки/})).toBeTruthy()
 expect(screen.queryByLabelText('Силовой приоритет')).toBeNull()
 click('Пропустить');expect(screen.getByRole('heading',{name:/Твои ответы/})).toBeTruthy();click('Сохранить и начать')
 await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));expect(save.mock.calls[0][0]).toMatchObject(base)
 expect(save.mock.calls[0][0]).toMatchObject({target_weight_kg:80,body_now:4,body_target:2})
 expect(save.mock.calls[0][0]).not.toHaveProperty('training_intake')
 expect(save.mock.calls[0][0]).not.toHaveProperty('sessions_per_week')
})
test('editing basic profile preserves detailed training conditions and body answers',async()=>{
 const initial={...base,training_intake:{priority:'bench',benchmarks:{bench:{reps:8,weight_kg:50}},target:{movement:'bench',weight_kg:100}},body_now:4,body_target:3,target_weight_kg:80,training_days:[0,2],equipment:['dumbbells'],sessions_per_week:2,session_minutes:45} as ProfileData
 const save=vi.fn(async(_p:ProfileData)=>{})
 render(<Questionnaire initial={initial} onSave={save} onCancel={()=>{}}/>)
 next();next();next();next();click('Сохранить и начать')
 await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));expect(save.mock.calls[0][0]).toMatchObject(initial)
})
