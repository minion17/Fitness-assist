import {afterEach, expect, test, vi} from 'vitest'
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import App from './App'
import {api, ApiError} from './telegram'
import {saveSnapshot} from './snapshot'
import {pending,rejectedWater} from './offline'

vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),api:vi.fn(),publicGet:vi.fn().mockResolvedValue([]),tgUser:{id:551,first_name:'Тест'},tg:undefined}))
afterEach(()=>{cleanup();localStorage.clear();history.replaceState(null,'','/');vi.mocked(api).mockReset()})

test('water button survives a committed-but-lost response; reconnect uses the exact durable UUID and date',async()=>{
  window.scrollTo=()=>{}
  const day=new Date().toLocaleDateString('sv-SE')
  const boot={auth:{id:551,progress:{xp:0,level:1,level_xp:0,level_xp_needed:100},profile:null,recommended_program:null,settings:{program_id:null}},food_day:{date:day,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},water:{ml:0,goal_ml:2000},week:{streak:0,days:[]},workout_logs:[],measurements:[],achievements:{items:[],new:[],freezes:0},programs:[],quests:null,ai:null}
  const seen=new Set<string>(),bodies:Record<string,unknown>[]=[]
  saveSnapshot(boot)
  let online=false
  vi.mocked(api).mockImplementation(async(path,init)=>{
    if(path==='/api/water'){
      const body=JSON.parse(String(init?.body));bodies.push(body)
      expect(body.day).toBe(day);expect(body.client_request_id).toMatch(/^[a-f0-9-]{36}$/)
      if(!seen.has(body.client_request_id)){seen.add(body.client_request_id);boot.water.ml+=body.delta_ml}
      if(!online)throw new ApiError(500,'server committed but response lost')
      return {...boot.water,xp_awarded:0,xp_revoked:0} as never
    }
    if(path.startsWith('/api/bootstrap'))return boot as never
    return null
  })
  render(<App/>)
  fireEvent.click(screen.getByRole('button',{name:'Добавить воды, 250 мл'}))
  await waitFor(()=>expect(pending()).toHaveLength(1))
  expect(bodies).toHaveLength(1)
  expect(boot.water.ml).toBe(250)
  online=true;window.dispatchEvent(new Event('online'))
  await waitFor(()=>expect(pending()).toEqual([]))
  expect(bodies).toHaveLength(2);expect(bodies[1]).toEqual(bodies[0]);expect(boot.water.ml).toBe(250)
  expect(rejectedWater()).toEqual([])
})
