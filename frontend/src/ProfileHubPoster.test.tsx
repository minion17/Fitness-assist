import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import ProfileHubPoster from './ProfileHubPoster'
import type {EconomyState} from './Economy'
import type {Achievement} from './Progress'
vi.mock('./mascotSkins',()=>({readMascotSkin:()=>({id:'original'}),mascotImage:(_skin:unknown,pose:string)=>'/images/nex/white/'+pose+'-still.webp'}))
const state={enabled:true,xp:420,level:3,level_xp:20,level_xp_needed:100,available:17,pending:5,debt:0,today_xp:10,domains:[],items:[],active_nick:null,active_theme:null,price_version:'v1',qualified_14:1,timezone:'UTC',rest_can_plan:true,rest_planned_tomorrow:false,rest_pending_today:false,rest_completed_today:false} satisfies EconomyState
const awards:Achievement[]=[
 {code:'first_water',icon:'water',title:'Первая вода',hint:'',progress:1,target:1,unlocked_at:'2026-12-29'},
 {code:'first_meal',icon:'meal',title:'Первое блюдо',hint:'',progress:0,target:1,unlocked_at:null},
 {code:'first_workout',icon:'workout',title:'Первая тренировка',hint:'',progress:1,target:1,unlocked_at:'2026-12-30'},
]
const props=()=>({displayName:'Александр Семич',username:'@sasha',synced:'Синхронизировано',avatar:<span>А</span>,mascot:<button>Настроить NEX</button>,economy:state,awards,onRewards:vi.fn(),onAcademy:vi.fn(),onData:vi.fn(),hasData:true,onSettings:vi.fn(),onAwards:vi.fn()})
afterEach(cleanup)
it('renders real level, total and current XP, spendable rather than pending diamonds, only unlocked achievements',()=>{
 const p=props();render(<ProfileHubPoster {...p}/>)
 expect(screen.getByRole('heading',{name:'Александр Семич'})).toBeTruthy()
 expect(screen.getByText('@sasha')).toBeTruthy()
 expect(screen.getByText('420 XP')).toBeTruthy()
 expect(screen.getByRole('progressbar',{name:'Опыт до следующего уровня'}).getAttribute('aria-valuenow')).toBe('20')
 expect(screen.getByRole('button',{name:'Доступно 17 алмазов. Открыть награды'})).toBeTruthy()
 expect(screen.getByRole('button',{name:'Витрина наград: 2 из 3 получено'})).toBeTruthy()
 expect(screen.getByRole('img',{name:'Первая тренировка'})).toBeTruthy()
 expect(screen.queryByRole('img',{name:'Первое блюдо'})).toBeNull()
})
it('invokes each route independently and preserves interactive mascot',()=>{
 const p=props();render(<ProfileHubPoster {...p}/>)
 fireEvent.click(screen.getByRole('button',{name:'Академия NEX'}));expect(p.onAcademy).toHaveBeenCalledOnce()
 fireEvent.click(screen.getByRole('button',{name:'Награды и развитие'}));expect(p.onRewards).toHaveBeenCalledOnce()
 fireEvent.click(screen.getByRole('button',{name:'Мои данные'}));expect(p.onData).toHaveBeenCalledOnce()
 fireEvent.click(screen.getByRole('button',{name:'Настройки'}));expect(p.onSettings).toHaveBeenCalledOnce()
 fireEvent.click(screen.getByRole('button',{name:'Витрина наград: 2 из 3 получено'}));expect(p.onAwards).toHaveBeenCalledOnce()
 expect(screen.getByRole('button',{name:'Настроить NEX'})).toBeTruthy()
})
it('omits unavailable academy, exposes questionnaire and leaves honest zero awards without illustrative fakes',()=>{
 const p=props();render(<ProfileHubPoster {...p} awards={[]} onAcademy={undefined} hasData={false}/>)
 expect(screen.queryByRole('button',{name:'Академия NEX'})).toBeNull()
 expect(screen.getByRole('button',{name:'Витрина наград: 0 из 0 получено'})).toBeTruthy()
 expect(screen.queryByRole('img')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Заполнить анкету'}));expect(p.onData).toHaveBeenCalledOnce()
})

it('balances the three wallet numbers and uses one coherent portrait treatment across the four destinations',()=>{
 const {container}=render(<ProfileHubPoster {...props()}/>)
 const wallet=container.querySelector('.profile-poster-economy')!
 expect([...wallet.querySelectorAll('.profile-poster-stat strong')].map(e=>e.textContent)).toEqual(['3','420 XP','17'])
 expect(wallet.querySelector('.diamond-gem')?.getAttribute('src')).toBe('/images/economy/diamond-nex.svg')
 const arts=[...container.querySelectorAll('.profile-poster-tile-art img')].map(e=>e.getAttribute('src'))
 expect(arts).toEqual(['thinking','celebrate','happy','calm'].map(p=>'/images/nex/white/'+p+'-still.webp'))
})
