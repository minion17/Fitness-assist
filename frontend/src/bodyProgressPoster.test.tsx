import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Body from './Body'
import EnergyCard from './Energy'
import { api } from './telegram'
import { FIGURE } from './muscleFigure'
vi.mock('./telegram',()=>({api:vi.fn(),postJson:(body:unknown)=>({method:'POST',body:JSON.stringify(body)})}))
afterEach(()=>{cleanup();vi.clearAllMocks()})
const measurements=Array.from({length:12},(_,i)=>({id:i+1,measured_on:`2026-12-${24-i}`,weight_kg:81.5+i*.1,waist_cm:87.1+i*.1,chest_cm:102.4,hips_cm:98,body_fat_pct:19.8}))
it('shows every metric of a historical measurement with separate labels and reveals older records',()=>{
 const onDelete=vi.fn().mockResolvedValue(undefined)
 render(<Body measurements={measurements} canEdit hideWeight onDelete={onDelete} onSave={vi.fn()}/>)
 const row=screen.getByRole('group',{name:'Замер за 24 дек.'})
 expect(within(row).getByText('Талия')).toBeTruthy()
 expect(within(row).getByText('Грудь')).toBeTruthy()
 expect(within(row).getByText('Бёдра')).toBeTruthy()
 expect(within(row).getByText('% жира')).toBeTruthy()
 expect(row.textContent).toContain('81,5')
 expect(row.textContent).toContain('19,8')
 expect(screen.queryByRole('group',{name:'Замер за 13 дек.'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Показать ещё 2'}))
 expect(screen.getByRole('group',{name:'Замер за 13 дек.'})).toBeTruthy()
 fireEvent.click(within(row).getByRole('button',{name:'Удалить замер за 24 дек.'}))
 fireEvent.click(within(row).getByRole('button',{name:'Отмена'}))
 expect(onDelete).not.toHaveBeenCalled()
 expect(within(row).getByRole('button',{name:'Удалить замер за 24 дек.'})).toBeTruthy()
})
it('reports separate estimate inputs and never claims a fixed rate for the suggested calorie target',async()=>{
 vi.mocked(api).mockResolvedValue({ready:true,formula:2778,days_logged:27,weighins:10,need_days:10,need_weighins:3,target_weight_kg:79,kcal_override:2250,goal:'fat_loss',tdee:2630,intake:2260,kg_per_week:-.34,suggest:2180,in_30_days:80,eta:'2027-02-13',kcal_auto:false} as never)
 render(<EnergyCard calories={2250} onNormChanged={vi.fn()}/>)
 const metrics=await screen.findByRole('group',{name:'Данные за 4 недели'})
 expect(within(metrics).getByText('По формуле')).toBeTruthy()
 expect(within(metrics).getByText('Питание')).toBeTruthy()
 expect(within(metrics).getByText('Вес / нед.')).toBeTruthy()
 expect(screen.getByRole('button',{name:/^Сделать норму 2\s180 ккал$/})).toBeTruthy()
 expect(screen.getByRole('switch',{name:'Пересчитывать норму автоматически'})).toBeTruthy()
})

it('shows a clearly identified body measurement diagram and preserves missing values without inferring measurements',()=>{
 const partial=[{id:1,measured_on:'2026-12-24',weight_kg:81.5,waist_cm:87.1,chest_cm:null,hips_cm:98,body_fat_pct:null}]
 render(<Body measurements={partial} canEdit hideWeight onDelete={vi.fn()} onSave={vi.fn()}/>)
 const diagram=screen.getByRole('group',{name:'Схема замеров тела'})
 expect(within(diagram).getByText('87,1')).toBeTruthy()
 expect(within(diagram).getByText('98')).toBeTruthy()
 expect(within(diagram).getAllByText('—')).toHaveLength(2)
 expect(within(diagram).getByText('Грудь')).toBeTruthy()
 expect(screen.getByRole('button',{name:'+ Добавить замер'})).toBeTruthy()
})

it.each(['male','female'] as const)('uses the existing neutral %s training anatomy with three measurement guides, not a weight-driven silhouette',sex=>{
 const props={canEdit:true,hideWeight:true,onSave:vi.fn(),onDelete:vi.fn(),sex}
 const {container,rerender}=render(<Body {...props} measurements={measurements}/>)
 const svg=container.querySelector('.body-measure-figure')!
 expect(svg.getAttribute('viewBox')).toBe(FIGURE[sex].front.box)
 expect(svg.querySelector('.muscle-base path')?.getAttribute('d')).toBe(FIGURE[sex].front.outline)
 expect(svg.querySelectorAll('.body-measure-guides line')).toHaveLength(3)
 expect(svg.querySelectorAll('.muscle-zone.on')).toHaveLength(0)
 expect(screen.queryByText('Схема замеров')).toBeNull()
 const before=svg.innerHTML;rerender(<Body {...props} measurements={[{...measurements[0],weight_kg:125,chest_cm:140}]}/>);expect(container.querySelector('.body-measure-figure')!.innerHTML).toBe(before)
})
