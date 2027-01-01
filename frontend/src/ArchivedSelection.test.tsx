import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import App from './App'
import {api} from './telegram'
import {saveSnapshot} from './snapshot'
const identity=vi.hoisted(()=>({id:-876,first_name:'Synthetic'}))
vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),api:vi.fn(),publicGet:vi.fn().mockResolvedValue([]),tgUser:identity,tg:{initData:'dev=-876',ready:()=>{},expand:()=>{}}}))
beforeEach(()=>{localStorage.clear();sessionStorage.clear();window.scrollTo=()=>{}})
afterEach(()=>{cleanup();localStorage.clear();sessionStorage.clear();vi.resetAllMocks()})
const program={id:777,name:'Возвращённая программа',goal:'Своя программа',is_personal:true,level:'beginner',days_per_week:1,description:null,days:[{id:10,day_name:'Жим',day_order:1,exercises:[{exercise_id:1,name:'Жим штанги лежа',sets:3,reps:'8',rest_seconds:60,notes:null}]}]}
function snapshot(selected:number|null){
 const date=new Date().toLocaleDateString('sv-SE')
 const profile={sex:'male',birth_year:1995,height_cm:180,weight_kg:74,activity:'moderate',goal:'maintenance',targets:{calories:2200,protein:118,fat:65,carbs:280}}
 return {auth:{id:identity.id,progress:{xp:0,level:1,level_xp:0,level_xp_needed:100},profile,recommended_program:null,settings:{program_id:selected}},food_day:{date,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},water:{ml:0,goal_ml:2000},week:{streak:0,days:[]},workout_logs:[],measurements:[],achievements:{items:[],new:[],freezes:0},programs:[program],quests:null,ai:null}
}
it('server-cleared selection is not reactivated when a previously archived plan returns',async()=>{
 localStorage.setItem('fa.programId:-876','777')
 saveSnapshot(snapshot(777))
 vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/bootstrap')?snapshot(null) as never:null)
 render(<App/>)
 await waitFor(()=>expect(localStorage.getItem('fa.programId:-876')).toBeNull())
 expect(vi.mocked(api).mock.calls.filter(c=>c[0]==='/api/settings')).toHaveLength(0)
 fireEvent.click(await screen.findByRole('button',{name:'Тренировки'}))
 fireEvent.click(await screen.findByRole('button',{name:'Программы'}))
 expect(await screen.findByText('Возвращённая программа')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Выбрать'}))
 await waitFor(()=>expect(vi.mocked(api)).toHaveBeenCalledWith('/api/settings',expect.objectContaining({body:JSON.stringify({program_id:777})})))
 expect(localStorage.getItem('fa.programId:-876')).toBe('777')
})
it('offline startup still uses the last valid selection',async()=>{
 localStorage.setItem('fa.programId:-876','777');saveSnapshot(snapshot(777))
 vi.mocked(api).mockRejectedValue(new Error('offline'))
 render(<App/>)
 await screen.findByRole('navigation',{name:'Основная навигация'})
 await waitFor(()=>expect(localStorage.getItem('fa.programId:-876')).toBe('777'))
})
