import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App'
import { api, publicGet } from './telegram'
import { saveSnapshot } from './snapshot'

const identity=vi.hoisted(()=>({id:-987,first_name:'Demo',active:false}))
vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),api:vi.fn(),publicGet:vi.fn().mockResolvedValue([]),tgUser:identity,get tg(){return identity.active?{initData:'dev=-987',ready:()=>{},expand:()=>{}}:undefined}}))
afterEach(()=>{identity.active=false;cleanup();localStorage.clear();sessionStorage.clear();vi.resetAllMocks()})

test('profile keeps fallback FAQ when Academy preview is off, and settings last',async()=>{
 window.scrollTo=()=>{}
 const date=new Date().toLocaleDateString('sv-SE')
 const boot={auth:{id:identity.id,progress:{xp:9700,level:19,level_xp:250,level_xp_needed:1000},profile:null,recommended_program:null,settings:{program_id:null}},food_day:{date,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},water:{ml:0,goal_ml:2000},week:{streak:0,days:[]},workout_logs:[],measurements:[],achievements:{items:[{code:'first_water',icon:'🏆',title:'Вода',hint:'Тест',progress:1,target:1,unlocked_at:date,pinned:true,featured:true,title_selected:true},{code:'locked',icon:'🏆',title:'Закрытая',hint:'Тест',progress:0,target:1,unlocked_at:null}],new:[],freezes:0},programs:[],quests:null,ai:null}
 saveSnapshot(boot)
 vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/bootstrap')?boot as never:null)
 render(<App/>)
 fireEvent.click(screen.getByRole('button',{name:'Профиль'}))
 await screen.findByRole('button',{name:/Настройки/})
 expect(screen.queryByRole('button',{name:/Моё здоровье/})).toBeNull()
 const identityCard=document.querySelector('.profile-identity')!
 const awards=screen.getByRole('button',{name:'Все награды'})
 expect(awards.textContent).toContain('1 из 2')
 expect(identityCard.querySelector('.medal')).toBeNull()
 expect(identityCard.querySelector('.profile-title')).toBeNull()
 expect(screen.queryByText('9700 XP всего')).toBeNull()
 expect(screen.getByText(/250\s*\/\s*1\s*000 XP до уровня 20/)).toBeTruthy()
 expect(screen.queryByRole('button',{name:'Награды и развитие'})).toBeNull()
 const faq=screen.getByRole('button',{name:/Частые вопросы/})
 const settings=screen.getByRole('button',{name:/Настройки/})
 expect(faq.nextElementSibling).toBe(settings)
 expect(settings.nextElementSibling).toBeNull()
 expect(faq.classList.contains('profile-support-entry')).toBe(true)
 fireEvent.click(faq)
 expect(await screen.findByRole('heading',{name:'Частые вопросы?'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:/Назад/}))
 fireEvent.click(screen.getByRole('button',{name:/Настройки/}))
 expect(screen.getByRole('heading',{name:'Настройки'})).toBeTruthy()
})

test('paid account has a compact subscription management route from settings with no marketing tile',async()=>{
 vi.mocked(publicGet).mockResolvedValue([] as never)
 window.scrollTo=()=>{}
 const date=new Date().toLocaleDateString('sv-SE')
 const boot={auth:{id:identity.id,progress:{xp:100,level:2,level_xp:0,level_xp_needed:100},profile:null,recommended_program:null,settings:{program_id:null}},food_day:{date,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},water:{ml:0,goal_ml:2000},week:{streak:0,days:[]},workout_logs:[],measurements:[],achievements:{items:[],new:[],freezes:0},programs:[],quests:null,ai:null}
 saveSnapshot(boot)
 vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/bootstrap')?boot as never:path==='/api/subscription'?{active:true,expires_at:null,checkout_available:false} as never:null)
 render(<App/>)
 fireEvent.click(screen.getByRole('button',{name:'Профиль'}))
 fireEvent.click(screen.getByRole('button',{name:/Настройки/}))
 expect(screen.queryByRole('button',{name:'NEXTLY PRO'})).toBeNull()
 fireEvent.click(await screen.findByRole('button',{name:'Управление подпиской'}))
 expect(await screen.findByText('Доступ активен')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Назад в настройки'}))
 expect(screen.getByRole('heading',{name:'Настройки'})).toBeTruthy()
})

test('when Academy is enabled Profile consolidates FAQ and puts health inside MyData with return',async()=>{
 window.scrollTo=()=>{};identity.active=true;vi.mocked(publicGet).mockResolvedValue([])
 const date=new Date().toLocaleDateString('sv-SE')
 const profile={sex:'male',birth_year:1998,height_cm:182,weight_kg:78.4,activity:'moderate',goal:'weight_loss',targets:{calories:2100,protein:150,fat:70,carbs:220}}
 const boot={auth:{id:identity.id,academy_preview:true,economy_preview:true,progress:{xp:0,level:1,level_xp:0,level_xp_needed:100},profile,recommended_program:null,settings:{program_id:null}},food_day:{date,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},water:{ml:0,goal_ml:2000},week:{streak:0,days:[]},workout_logs:[],measurements:[],achievements:{items:[],new:[],freezes:0},programs:[],quests:null,ai:null}
 const wallet={enabled:true,xp:0,level:1,level_xp:0,level_xp_needed:100,available:5,pending:0,debt:0,today_xp:0,domains:[],items:[],active_nick:null,active_theme:null,price_version:'v1',qualified_14:0,timezone:'UTC',rest_can_plan:false,rest_planned_tomorrow:false,rest_pending_today:false,rest_completed_today:false}
 saveSnapshot(boot)
 vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/bootstrap')?boot as never:path==='/api/economy/activate'?wallet as never:null)
 render(<App/>)
 fireEvent.click(screen.getByRole('button',{name:'Профиль'}))
 expect(await screen.findByRole('button',{name:/Академия NEX/})).toBeTruthy()
 expect(screen.queryByRole('button',{name:/Частые вопросы/})).toBeNull()
 expect(screen.queryByRole('button',{name:/Моё здоровье/})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Мои данные'}))
 fireEvent.click(await screen.findByRole('button',{name:/Моё здоровье/}))
 expect(await screen.findByRole('heading',{name:'Моё здоровье'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:/Мои данные|Назад/}))
 expect(await screen.findByRole('button',{name:/Моё здоровье/})).toBeTruthy()
 expect(document.querySelector('main[data-screen="progress"]')).toBeTruthy()
})

test('wallet profile opens a single rewards hub, keeps actual awards/shop/game and returns to the correct page',async()=>{
 window.scrollTo=()=>{};identity.active=true;vi.mocked(publicGet).mockResolvedValue([])
 const date=new Date().toLocaleDateString('sv-SE')
 const boot={auth:{id:identity.id,economy_preview:true,progress:{xp:44,level:2,level_xp:12,level_xp_needed:100},profile:{sex:'male',birth_year:1998,height_cm:182,weight_kg:78.4,activity:'moderate',goal:'weight_loss',targets:{calories:2100,protein:150,fat:70,carbs:220}},recommended_program:null,settings:{program_id:null}},food_day:{date,items:[],totals:{kcal:0,protein_g:0,fat_g:0,carbs_g:0}},water:{ml:0,goal_ml:2000},week:{streak:3,days:[]},workout_logs:[],measurements:[],achievements:{items:[{code:'first_meal',icon:'🍎',title:'Первый шаг',hint:'Запиши блюдо',progress:1,target:1,unlocked_at:date}],new:[],freezes:0},programs:[],quests:null,ai:null}
 const wallet={enabled:true,xp:44,level:2,level_xp:12,level_xp_needed:100,available:5,pending:0,debt:0,today_xp:12,domains:[],items:[],active_nick:null,active_theme:null,price_version:'v1',qualified_14:0,timezone:'UTC',rest_can_plan:false,rest_planned_tomorrow:false,rest_pending_today:false,rest_completed_today:false}
 vi.mocked(api).mockImplementation(async path=>path.startsWith('/api/bootstrap')?boot as never:path==='/api/economy/activate'?wallet as never:null)
 saveSnapshot(boot);render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Профиль'}))
 const entry=await screen.findByRole('button',{name:'Награды и развитие'})
 expect(screen.queryByRole('heading',{name:'Каждый день сильнее'})).toBeNull()
 expect(screen.queryByRole('button',{name:'Все награды'})).toBeNull()
 expect(document.querySelector('.profile-level')).toBeNull()
 expect(document.querySelector('.streak-chip')).toBeNull()
 expect(document.querySelector('.profile-poster-level')?.textContent).toContain('44 XP')
 expect(screen.getByRole('progressbar',{name:'Опыт до следующего уровня'}).getAttribute('aria-valuenow')).toBe('12')
 expect(screen.getByRole('button',{name:'Доступно 5 алмазов. Открыть награды'})).toBeTruthy()
 expect(screen.getByRole('button',{name:'Витрина наград: 1 из 1 получено'})).toBeTruthy()
 expect(screen.getByRole('img',{name:'Первый шаг'})).toBeTruthy()
 fireEvent.click(entry);expect(screen.getByRole('heading',{name:'Награды и развитие'})).toBeTruthy()
 expect(screen.getAllByRole('heading',{name:'Каждый день сильнее'})).toHaveLength(1)
 fireEvent.click(screen.getByRole('button',{name:/Магазин оформления/}));expect(screen.getByRole('heading',{name:'Твой стиль'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:/Награды и развитие/}));expect(screen.getByRole('heading',{name:'Награды и развитие'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Мини-игры NEX'}));expect(screen.getByRole('heading',{name:'Последовательность'})).toBeTruthy();fireEvent.keyDown(window,{key:'Escape'});expect(screen.getByRole('heading',{name:'Награды и развитие'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Достижения'}));expect(screen.getByRole('heading',{name:'Награды'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Назад'}));expect(screen.getByRole('heading',{name:'Награды и развитие'})).toBeTruthy()
 fireEvent.keyDown(window,{key:'Escape'});expect(screen.getByRole('button',{name:'Награды и развитие'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Главная'}));expect(screen.queryByRole('button',{name:'Открыть прогресс и оформление'})).toBeNull();expect(document.querySelector('.economy-compact')).toBeNull()
})
