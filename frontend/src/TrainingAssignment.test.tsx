import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {api} from './telegram'
import TrainingAssignment from './TrainingAssignment'
import type {Program} from './types'
vi.mock('./telegram',()=>({api:vi.fn(),postJson:(body:unknown)=>({method:'POST',body:JSON.stringify(body)})}))
afterEach(()=>{cleanup();vi.clearAllMocks()})
const p:Program={id:2,name:'Адаптивная',goal:'nextly_adaptive_v1',level:'advanced',description:null,days_per_week:2,days:[],schedule:{kind:'weekly',weekdays:[0,2],next_date:'2026-12-23',assignment:{status:'missed',due_date:'2026-12-21',next_date:'2026-12-23',day_id:10,round:1,events:[]}}}
it('shows a missed appointment and never claims a workout was performed',async()=>{
 const updated={...p,schedule:{...p.schedule,next_date:'2026-12-28'}}
 vi.mocked(api).mockResolvedValue(updated)
 const saved=vi.fn()
 render(<TrainingAssignment program={p} onSaved={saved}/>)
 expect(screen.getByText(/Пропущена дата 21.12/)).toBeTruthy()
 expect(screen.getByText(/Круг и подходы не засчитываются/)).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Отметить пропуск даты'}))
 await waitFor(()=>expect(saved).toHaveBeenCalledWith(updated))
 expect(api).toHaveBeenCalledWith('/api/programs/2/assignment/defer',expect.objectContaining({body:expect.stringContaining('"action":"skipped"')}))
})
it('keeps the same request id after uncertain network failure',async()=>{
 vi.mocked(api).mockRejectedValueOnce(new Error('Нет связи')).mockResolvedValueOnce(p)
 render(<TrainingAssignment program={p} onSaved={vi.fn()}/>)
 const action=screen.getByRole('button',{name:'Перенести на следующую дату'})
 fireEvent.click(action); await screen.findByRole('alert')
 fireEvent.click(action); await waitFor(()=>expect(api).toHaveBeenCalledTimes(2))
 expect(vi.mocked(api).mock.calls[0]).toEqual(vi.mocked(api).mock.calls[1])
})

it('makes schedule history compact and reveals clearly separated date and status on demand',()=>{
 const program:Program={...p,schedule:{...p.schedule!,assignment:{...p.schedule!.assignment!,status:'upcoming',due_date:'2026-12-31',events:[{from:'2026-12-29',to:'2026-12-31',action:'rescheduled',round:1,day_id:10,recorded_on:'2026-12-29'}]}}}
 render(<TrainingAssignment program={program} onSaved={vi.fn()}/>)
 const summary=screen.getByText('История дат')
 const details=summary.closest('details')!
 expect(details.open).toBe(false)
 expect(screen.queryByRole('button',{name:'Перенести на следующую дату'})).toBeNull()
 fireEvent.click(summary.closest('summary')!)
 expect(details.open).toBe(true)
 expect(screen.getByText('Перенесена')).toBeTruthy()
 expect(screen.getByText('29.12 → 31.12')).toBeTruthy()
})
