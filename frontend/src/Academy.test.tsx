import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Academy from './Academy'
import { api } from './telegram'

vi.mock('./telegram',()=>({api:vi.fn(),postJson:(body:unknown)=>({method:'POST',body:JSON.stringify(body)})}))
vi.mock('./mascotSkins',()=>({readMascotSkin:()=>({id:'original'}),mascotImage:()=>'/images/nex/white/idle-still.webp'}))
const wallet={enabled:true,pending:5,available:5}
const qs=[{id:'p1',prompt:'Вопрос один',options:[{id:'a',text:'Первый'},{id:'b',text:'Другой'}],safety_critical:false},{id:'p2',prompt:'Вопрос два',options:[{id:'a',text:'Второй'},{id:'b',text:'Неверно'}],safety_critical:true}]
const lesson={id:'nutrition.label',course_id:'nutrition',title:'Этикетка',mode:'standard',version:'v1',scene:'Ситуация',principle:['Правило'],example:{prompt:'Задача',answer:'Пояснение'},exercise:{base:240,label:'Учебный пример',unit:'ккал',max:200},sources:[],questions:qs,review_questions:[qs[0]]}
function academyState(mastered=false,passed=false){return {enabled:true,version:'v1',review_status:'draft_expert_review_required',completed_count:passed?1:0,all_badges:false,due:[],courses:[{id:'nutrition',title:'Питание без догадок',short:'Питание',description:'Состав',badge:'Осознанное питание',symbol:'N',target:'food',lessons:[{id:lesson.id,title:lesson.title,mastered,review_due:false}],mastered_count:mastered?1:0,badge_earned:passed,exam_available:mastered,reward:5,completed_on:null}]}}
const feedback=qs.map(q=>({id:q.id,prompt:q.prompt,correct:true,correct_choice:q.options[0].text,explanation:'Разбор',safety_critical:q.safety_critical}))
beforeEach(()=>{vi.clearAllMocks();vi.spyOn(window,'scrollTo').mockImplementation(()=>{})})
afterEach(()=>{cleanup();vi.restoreAllMocks()})

describe('NEX Academy',()=>{
 it('opens actual lesson, adjusts worked example, submits selected answers and trusts server progress',async()=>{
  let state=academyState()
  vi.mocked(api).mockImplementation(async(path,init)=>{
   if(path==='/api/academy')return state
   if(path.includes('/lessons/')&&init?.method!=='POST')return lesson
   if(path.endsWith('/practice')) {expect(JSON.parse(String(init?.body))).toEqual({mode:'standard',answers:{p1:'a',p2:'a'}});state=academyState(true);return {passed:true,score:2,total:2,feedback,state}}
   throw new Error(path)
  })
  render(<Academy onBack={()=>{}} onEconomyChanged={()=>{}}/>)
  fireEvent.click(await screen.findByRole('button',{name:/Питание без догадок/}))
  fireEvent.click(screen.getByRole('button',{name:/Этикетка/}))
  expect(await screen.findByText('Ситуация')).toBeTruthy()
  fireEvent.change(screen.getByRole('slider'),{target:{value:'75'}})
  expect(screen.getByText('180 ккал')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Начать практику'}))
  expect((screen.getByRole('button',{name:'Проверить ответы'}) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('radio',{name:'Первый'}));fireEvent.click(screen.getByRole('radio',{name:'Второй'}))
  fireEvent.click(screen.getByRole('button',{name:'Проверить ответы'}))
  expect(await screen.findByText('Урок освоен')).toBeTruthy()
 })
 it('keeps exam reward server-authoritative, shows verdict and callback, allows back without purchase or diary writes',async()=>{
  const changed=vi.fn(), back=vi.fn()
  vi.mocked(api).mockImplementation(async(path)=>{
   if(path==='/api/academy')return academyState(true)
   if(path==='/api/academy/exams/start')return {attempt_id:'exam1',course_id:'nutrition',mode:'standard',version:'v1',questions:qs}
   if(path.endsWith('/submit'))return {passed:true,score:2,total:2,feedback,awarded:5,state:academyState(true,true),economy:wallet,course_id:'nutrition',safety_passed:true}
   throw new Error(path)
  })
  render(<Academy entryCourse="nutrition" onBack={back} onEconomyChanged={changed}/>)
  fireEvent.click(await screen.findByRole('button',{name:/Начать экзамен/}))
  fireEvent.click(await screen.findByRole('radio',{name:'Первый'}));fireEvent.click(screen.getByRole('radio',{name:'Второй'}))
  fireEvent.click(screen.getByRole('button',{name:'Проверить экзамен'}))
  expect(await screen.findByText('+5 алмазов')).toBeTruthy()
  expect(changed).toHaveBeenCalledWith(wallet)
  fireEvent.click(screen.getByRole('button',{name:'Выйти из Академии'}))
  expect(back).toHaveBeenCalledTimes(1)
 })
 it('clearly handles unavailable server without inventing a reward',async()=>{
  vi.mocked(api).mockRejectedValue(new Error('Нет связи'))
  render(<Academy onBack={()=>{}} onEconomyChanged={()=>{}}/>)
  expect((await screen.findByRole('alert')).textContent).toContain('Нет связи')
  expect(screen.queryByText('+5 алмазов')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Повторить загрузку'}))
  await waitFor(()=>expect(api).toHaveBeenCalledTimes(2))
 })
})
