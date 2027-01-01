import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import Questionnaire from './Questionnaire'
import type {ProfileData} from './profile'
vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),tgUser:{id:-777,first_name:'Synthetic'}}))
const initial:ProfileData={sex:'male',birth_year:1995,height_cm:180,weight_kg:74,activity:'moderate',goal:'maintenance',target_weight_kg:74}
beforeEach(()=>{localStorage.clear();sessionStorage.clear();window.scrollTo=()=>{}})
afterEach(cleanup)
it('interruption preserves private draft but explicit cancel discards it and reopens saved data',()=>{
 const onCancel=vi.fn(),onSave=vi.fn()
 let mounted=render(<Questionnaire initial={initial} onSave={onSave} onCancel={onCancel}/>)
 fireEvent.change(screen.getByLabelText('Вес',{exact:true}),{target:{value:'84'}})
 mounted.unmount()
 mounted=render(<Questionnaire initial={initial} onSave={onSave} onCancel={onCancel}/>)
 expect((screen.getByLabelText('Вес',{exact:true}) as HTMLInputElement).value).toBe('84')
 fireEvent.click(screen.getByRole('button',{name:'Отмена'}));expect(onCancel).toHaveBeenCalledTimes(1);expect(onSave).not.toHaveBeenCalled()
 mounted.unmount();render(<Questionnaire initial={initial} onSave={onSave} onCancel={onCancel}/>)
 expect((screen.getByLabelText('Вес',{exact:true}) as HTMLInputElement).value).toBe('74')
})
it('back first returns the previous step, then closes an edit at step one without saving',()=>{
 const onCancel=vi.fn(),onSave=vi.fn()
 render(<Questionnaire initial={initial} onSave={onSave} onCancel={onCancel}/>)
 fireEvent.click(screen.getByRole('button',{name:'Продолжить'}))
 expect(screen.getByRole('heading',{name:/Основная цель/})).toBeTruthy()
 fireEvent.keyDown(window,{key:'Escape'})
 expect(screen.getByRole('heading',{name:/О тебе/})).toBeTruthy()
 expect(onCancel).not.toHaveBeenCalled()
 fireEvent.keyDown(window,{key:'Escape'})
 expect(onCancel).toHaveBeenCalledTimes(1);expect(onSave).not.toHaveBeenCalled()
})
