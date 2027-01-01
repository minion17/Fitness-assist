import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import App from './App'
import {api,publicGet} from './telegram'
import {saveSnapshot} from './snapshot'
const identity=vi.hoisted(()=>({id:-987,first_name:'Synthetic',active:true}))
vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),api:vi.fn(),publicGet:vi.fn().mockResolvedValue([]),tgUser:identity,get tg(){return identity.active?{initData:'dev=-987',ready:()=>{},expand:()=>{}}:undefined}}))
beforeEach(()=>{identity.active=true;localStorage.clear();sessionStorage.clear();window.scrollTo=()=>{};vi.mocked(publicGet).mockResolvedValue([] as never)})
afterEach(()=>{cleanup();localStorage.clear();sessionStorage.clear();window.history.replaceState({},'','/');vi.resetAllMocks()})
function start(path='/'){
 window.history.replaceState({},'',path)
 const date=new Date().toLocaleDateString('sv-SE')
 const profile={sex:'male',birth_year:1995,height_cm:180,weight_kg:74,activity:'moderate',goal:'maintenance',target_weight_kg:74,targets:{calories:2200,protein:118,fat:65,carbs:280}}
 const boot={auth:{id:identity.id,progress:{xp:0,level:1,level_xp:0,level_xp_needed:100},profile,recommended_program:null,settings:{program_id:null}},food_day:{date,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},water:{ml:0,goal_ml:2000},week:{streak:0,days:[]},workout_logs:[],measurements:[],achievements:{items:[],new:[],freezes:0},programs:[],quests:null,ai:null}
 saveSnapshot(boot)
 vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/bootstrap')?boot as never:null)
 return render(<App/>)
}
it('month deep link is consumed at first entry; later Profile MyData is not hijacked by URL',async()=>{
 start('/?open=month')
 await screen.findByRole('navigation',{name:'Основная навигация'})
 expect(document.querySelector('main[data-screen=progress]')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Профиль'}))
 fireEvent.click(screen.getByRole('button',{name:'Мои данные'}))
 expect(await screen.findByRole('button',{name:'Изменить анкету'})).toBeTruthy()
 expect(screen.getByRole('heading',{name:'Мои данные'})).toBeTruthy()
 expect(screen.getByRole('group',{name:'Основные данные'})).toBeTruthy()
 expect(screen.getByRole('group',{name:'Дневная норма КБЖУ'})).toBeTruthy()
})
it('settings is a proper back-stack layer on keyboard and returns to profile',async()=>{
 start()
 fireEvent.click(screen.getByRole('button',{name:'Профиль'}))
 fireEvent.click(screen.getByRole('button',{name:/^Настройки/}))
 await screen.findByRole('heading',{name:'Настройки'})
 fireEvent.keyDown(window,{key:'Escape'})
 await waitFor(()=>expect(screen.queryByRole('heading',{name:'Настройки'})).toBeNull())
 expect(screen.getByRole('button',{name:/^Настройки/})).toBeTruthy()
})
it('unauthenticated guest sees persistent explicit sample-data notice, no editable water action',async()=>{
 identity.active=false
 render(<App/>)
 expect(await screen.findByText('Демо-режим · пример данных',{exact:true})).toBeTruthy()
 expect(screen.queryByRole('button',{name:/Добавить воды/})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Питание'}))
 expect(screen.getByText('Демо-режим · пример данных',{exact:true})).toBeTruthy()
})
