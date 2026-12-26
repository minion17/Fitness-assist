import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App'
import { api } from './telegram'
import { saveSnapshot } from './snapshot'

const identity=vi.hoisted(()=>({id:-987,first_name:'Demo'}))
vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),api:vi.fn(),publicGet:vi.fn().mockResolvedValue([]),tgUser:identity,tg:undefined}))
afterEach(()=>{cleanup();localStorage.clear();sessionStorage.clear();vi.resetAllMocks()})

test('profile puts health and FAQ next to each other with matching entry design, settings last',async()=>{
 window.scrollTo=()=>{}
 const date=new Date().toLocaleDateString('sv-SE')
 const boot={auth:{id:identity.id,progress:{xp:0,level:1,level_xp:0,level_xp_needed:100},profile:null,recommended_program:null,settings:{program_id:null}},food_day:{date,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},water:{ml:0,goal_ml:2000},week:{streak:0,days:[]},workout_logs:[],measurements:[],achievements:{items:[],new:[],freezes:0},programs:[],quests:null,ai:null}
 saveSnapshot(boot)
 vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/bootstrap')?boot as never:null)
 render(<App/>)
 fireEvent.click(screen.getByRole('button',{name:'Профиль'}))
 const health=await screen.findByRole('button',{name:/Моё здоровье/})
 const faq=screen.getByRole('button',{name:/Частые вопросы/})
 const settings=screen.getByRole('button',{name:/Настройки/})
 expect(health.nextElementSibling).toBe(faq)
 expect(faq.nextElementSibling).toBe(settings)
 expect(settings.nextElementSibling).toBeNull()
 expect(health.classList.contains('profile-support-entry')).toBe(true)
 expect(faq.classList.contains('profile-support-entry')).toBe(true)
 fireEvent.click(faq)
 expect(await screen.findByRole('heading',{name:'Частые вопросы?'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:/Назад/}))
 fireEvent.click(screen.getByRole('button',{name:/Настройки/}))
 expect(screen.getByRole('heading',{name:'Настройки'})).toBeTruthy()
})
