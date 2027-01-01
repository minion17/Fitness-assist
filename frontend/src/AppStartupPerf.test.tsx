import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import App from './App'
import {publicGet} from './telegram'
vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),api:vi.fn().mockResolvedValue(null),publicGet:vi.fn(),tgUser:undefined,tg:undefined}))
beforeEach(()=>{localStorage.clear();sessionStorage.clear();window.scrollTo=()=>{};window.history.replaceState({},'','/')})
afterEach(()=>{cleanup();localStorage.clear();sessionStorage.clear();vi.resetAllMocks()})
it('guest home is interactive without fetching the exercise programme catalogue; workouts load it on demand',async()=>{
 let resolvePrograms:(value:unknown)=>void=()=>{}
 vi.mocked(publicGet).mockImplementation(path=>(path==='/api/programs'?new Promise(resolve=>{resolvePrograms=resolve}):Promise.resolve([])) as never)
 render(<App/>)
 const progress=await screen.findByRole('button',{name:/Прогресс дня:/})
 expect((progress as HTMLButtonElement).disabled).toBe(false)
 expect(vi.mocked(publicGet).mock.calls.filter(([p])=>p==='/api/programs')).toHaveLength(0)
 fireEvent.click(screen.getByRole('button',{name:'Тренировки'}))
 await waitFor(()=>expect(vi.mocked(publicGet).mock.calls.filter(([p])=>p==='/api/programs')).toHaveLength(1))
 resolvePrograms([])
 expect(await screen.findByRole('button',{name:'Программы'})).toBeTruthy()
})
