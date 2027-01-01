import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {useState} from 'react'
import {PrivacyCard} from './Consent'
import {api} from './telegram'
vi.mock('./telegram',async orig=>({...await orig<typeof import('./telegram')>(),tgUser:{id:-777,first_name:'Synthetic'},api:vi.fn()}))
afterEach(()=>{cleanup();vi.resetAllMocks();localStorage.clear()})
function Harness({initial=true}:{initial?:boolean}){ const [health,setHealth]=useState(initial);return <PrivacyCard consent={{ok:true,health,ai:false,docs:false,url:null}} onHealth={setHealth}/> }
const open=()=>fireEvent.click(screen.getByText('Данные и конфиденциальность',{exact:true}))
const checkbox=()=>screen.getByRole('checkbox',{name:/Учитывать (данные о здоровье|аллергии и травмы)/})
it('withdrawal asks before deleting documented record categories; cancel does not call server',async()=>{
 vi.mocked(api).mockResolvedValue({health_consent:false} as never)
 render(<Harness/>);open();fireEvent.click(checkbox())
 expect(vi.mocked(api)).not.toHaveBeenCalled()
 const dialog=screen.getByRole('dialog',{name:'Отозвать согласие?'})
 expect(within(dialog).getByText(/анализы и БАДы/)).toBeTruthy()
 expect(within(dialog).getByText(/персональный рацион/)).toBeTruthy()
 fireEvent.click(within(dialog).getByRole('button',{name:'Отмена'}))
 expect(vi.mocked(api)).not.toHaveBeenCalled();expect((checkbox() as HTMLInputElement).checked).toBe(true)
 fireEvent.click(checkbox());fireEvent.click(within(screen.getByRole('dialog',{name:'Отозвать согласие?'})).getByRole('button',{name:'Отозвать и удалить данные'}))
 await waitFor(()=>expect((checkbox() as HTMLInputElement).checked).toBe(false))
 expect(api).toHaveBeenCalledWith('/api/consent',expect.objectContaining({body:JSON.stringify({health:false})}))
})
it('grant is still one click and failed withdrawal stays checked with visible error',async()=>{
 vi.mocked(api).mockImplementation(async(_url,init)=>{const value=JSON.parse(String(init?.body)).health;if(!value)throw Error('network');return {health_consent:true} as never})
 render(<Harness initial={false}/>);open();fireEvent.click(checkbox())
 await waitFor(()=>expect((checkbox() as HTMLInputElement).checked).toBe(true));expect(screen.queryByRole('dialog')).toBeNull()
 fireEvent.click(checkbox());fireEvent.click(within(screen.getByRole('dialog',{name:'Отозвать согласие?'})).getByRole('button',{name:'Отозвать и удалить данные'}))
 expect(await within(screen.getByRole('dialog',{name:'Отозвать согласие?'})).findByRole('alert')).toBeTruthy()
 expect((checkbox() as HTMLInputElement).checked).toBe(true)
})
