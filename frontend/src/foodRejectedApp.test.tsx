import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from './App'
import { api, ApiError } from './telegram'
import { saveSnapshot } from './snapshot'
import { enqueue, pending, rejectedFood } from './offline'
import type { FoodItem } from './types'
vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),api:vi.fn(),publicGet:vi.fn().mockResolvedValue([]),tgUser:{id:551,first_name:'Тест'},tg:undefined}))
afterEach(()=>{cleanup();localStorage.clear();history.replaceState(null,'','/');vi.mocked(api).mockReset()})
test('App reconciles a terminal offline rejection, flashes it, and reload retains the review note without calories',async()=>{
  window.scrollTo=()=>{}
  const date=new Date().toLocaleDateString('sv-SE')
  const item:FoodItem={id:-1,client_request_id:'demo',product:{id:1,name:'Гречка',brand:null,category:null,kcal:200,protein_g:8,fat_g:5,carbs_g:20},kcal:300,protein_g:12,fat_g:7.5,carbs_g:30,amount_g:150,meal_type:'breakfast',logged_at:date+'T08:00:00Z'}
  const boot={auth:{id:551,progress:{xp:0,level:1,level_xp:0,level_xp_needed:100},profile:null,recommended_program:null,settings:{program_id:null}},food_day:{date,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},water:{ml:0,goal_ml:2000},week:{streak:0,days:[]},workout_logs:[],measurements:[],achievements:{items:[],new:[],freezes:0},programs:[],quests:null,ai:null}
  const job={kind:'food' as const,path:'/api/food-logs',local:-1,name:'Гречка',body:{client_request_id:'demo',product_id:1,day:date,amount_g:150},foodPreview:{date,item}}
  expect(enqueue(job)).toBe(true)
  saveSnapshot(boot)
  history.replaceState(null,'','/?open=food')
  vi.mocked(api).mockImplementation(async path=>{
    if(path==='/api/food-logs')throw new ApiError(422,'{"detail":"Продукт недоступен"}')
    if(path.startsWith('/api/bootstrap'))return boot as never
    return null
  })
  const {unmount}=render(<App/>)
  await screen.findByText('Не удалось записать: 1')
  expect(await screen.findByText(/Не удалось обработать записей питания: 1/)).toBeTruthy()
  await waitFor(()=>expect(pending()).toEqual([]))
  expect(screen.queryByText('300 ккал')).toBeNull()
  expect(rejectedFood()).toHaveLength(1)
  unmount();render(<App/>)
  fireEvent.click(await screen.findByText('Не удалось записать: 1'))
  expect(screen.getByText('Продукт недоступен')).toBeTruthy()
  const writes=vi.mocked(api).mock.calls.filter(c=>c[0]==='/api/food-logs')
  expect(writes).toHaveLength(1)
  fireEvent.click(screen.getByRole('button',{name:'Убрать из списка: Гречка'}))
  expect(screen.queryByText('Не удалось записать: 1')).toBeNull()
  expect(rejectedFood()).toEqual([])
})
