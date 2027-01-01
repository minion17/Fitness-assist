import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import EnergyCard from './Energy'
import {api} from './telegram'
vi.mock('./telegram',()=>({api:vi.fn(),postJson:(body:unknown)=>({method:'POST',body:JSON.stringify(body)})}))
afterEach(()=>{cleanup();vi.resetAllMocks()})
const energy={ready:false,formula:2200,days_logged:1,weighins:1,need_days:10,need_weighins:3,target_weight_kg:74,kcal_override:null,goal:'maintenance',kcal_auto:false}
it('invalid weight does not send null or replace the saved goal; empty input requires explicit removal',async()=>{
 vi.mocked(api).mockResolvedValue(energy as never)
 render(<EnergyCard onNormChanged={()=>{}}/>)
 const input=await screen.findByRole('textbox',{name:'Цель по весу, кг'})
 fireEvent.change(input,{target:{value:'301'}});fireEvent.blur(input)
 expect(vi.mocked(api).mock.calls.filter(([path])=>path==='/api/profile/target-weight')).toHaveLength(0)
 expect(screen.getByRole('alert').textContent).toMatch(/30.*300/)
 fireEvent.change(input,{target:{value:''}});fireEvent.blur(input)
 expect(vi.mocked(api).mock.calls.filter(([path])=>path==='/api/profile/target-weight')).toHaveLength(0)
 fireEvent.click(screen.getByRole('button',{name:'Убрать цель'}))
 await waitFor(()=>expect(api).toHaveBeenCalledWith('/api/profile/target-weight',{method:'POST',body:JSON.stringify({target_weight_kg:null})}))
})
it('valid decimal target saves only explicit valid value and refreshes profile; failed save has visible error',async()=>{
 let value=74,fail=false
 vi.mocked(api).mockImplementation(async(path,init)=>{if(path==='/api/profile/target-weight'){if(fail)throw Error('failed');value=JSON.parse(String(init?.body)).target_weight_kg;return {target_weight_kg:value} as never}return {...energy,target_weight_kg:value} as never})
 const refresh=vi.fn()
 render(<EnergyCard onNormChanged={refresh}/>)
 const input=await screen.findByRole('textbox',{name:'Цель по весу, кг'})
 fireEvent.change(input,{target:{value:'73,5'}});fireEvent.blur(input)
 await waitFor(()=>expect(refresh).toHaveBeenCalledTimes(1));expect(value).toBe(73.5)
 fail=true;fireEvent.change(input,{target:{value:'72'}});fireEvent.blur(input)
 await waitFor(()=>expect(screen.getByRole('alert').textContent).toMatch(/Не удалось/))
 expect(value).toBe(73.5)
})
it('ready estimate without a reliable suggestion never renders undefined calorie action or fake ready forecast',async()=>{
 vi.mocked(api).mockResolvedValue({...energy,ready:true,tdee:2100,intake:2080,kg_per_week:0.1,quality:'logged_only',note:'Записи неполные',auto_ready:false,suggest:1980} as never)
 render(<EnergyCard calories={2200} onNormChanged={()=>{}}/>)
 expect(await screen.findByRole('heading',{name:'Оценка расхода'})).toBeTruthy()
 expect(screen.getByText('Записи неполные')).toBeTruthy()
 expect(screen.getByRole('switch',{name:'Предлагать пересчёт'})).toBeTruthy()
 expect(screen.queryByRole('button',{name:/Сделать норму/})).toBeNull()
 expect(screen.queryByText(/undefined|NaN/)).toBeNull()
})

it('only a qualified modern proposal shows the explicit apply action, and omits unsupported forecasts',async()=>{
 vi.mocked(api).mockResolvedValue({...energy,ready:true,tdee:2100,intake:2080,kg_per_week:0.1,quality:'usable_for_review',auto_ready:true,suggest:2150,note:'Предложение готово'} as never)
 render(<EnergyCard calories={2200} onNormChanged={()=>{}}/>)
 expect(await screen.findByRole('button',{name:/Сделать норму 2\s150 ккал/})).toBeTruthy()
 expect(screen.getByRole('switch',{name:'Предлагать пересчёт'})).toBeTruthy()
 expect(screen.queryByText(/Прогноз при текущем темпе/)).toBeNull()
})

it('compact estimate shows the estimate and quality warning first, with controls preserved behind one detail disclosure',async()=>{
 vi.mocked(api).mockResolvedValue({...energy,ready:true,tdee:2100,intake:2080,kg_per_week:0.1,quality:'usable_for_review',auto_ready:true,suggest:2150,note:'Предложение готово'} as never)
 const {container}=render(<EnergyCard compact calories={2200} onNormChanged={()=>{}}/>)
 expect(await screen.findByText('Предложение готово')).toBeTruthy()
 const panel=container.querySelector('.energy-details') as HTMLDetailsElement
 expect(panel.open).toBe(false)
 expect(container.querySelector('.energy-main')?.textContent).toContain('2 100')
 const apply=screen.getByRole('button',{name:/Сделать норму 2\s150 ккал/});expect(panel.contains(apply)).toBe(false)
 fireEvent.click(screen.getByText('Данные и настройки'))
 expect(panel.open).toBe(true)
 expect(screen.getByRole('switch',{name:'Предлагать пересчёт'})).toBeTruthy()
 expect(screen.getByRole('textbox',{name:'Цель по весу, кг'})).toBeTruthy()
})
it('compact incomplete diary clearly distinguishes the formula from an observed estimate',async()=>{
 vi.mocked(api).mockResolvedValue({...energy,quality:'insufficient',note:'Записей пока недостаточно',auto_ready:false} as never)
 const {container}=render(<EnergyCard compact onNormChanged={()=>{}}/>)
 expect(await screen.findByText('Записей пока недостаточно')).toBeTruthy();expect(container.querySelector('.energy-main')?.textContent).toContain('по формуле')
 const panel=container.querySelector('.energy-details') as HTMLDetailsElement;expect(panel.open).toBe(false)
 fireEvent.click(screen.getByText('Данные и настройки'));expect(screen.getByRole('switch',{name:'Предлагать пересчёт'})).toBeTruthy()
 expect(screen.queryByRole('button',{name:/Сделать норму/})).toBeNull()
})
