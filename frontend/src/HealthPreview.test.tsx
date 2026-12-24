import { configure,cleanup,fireEvent,render,screen,waitFor,within } from '@testing-library/react'
import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest'
import HealthPreview from './HealthPreview'
import { api } from './telegram'
import { healthTestServer } from './healthTestServer'
configure({asyncUtilTimeout:10000})
const identity=vi.hoisted(()=>({id:-961}))
vi.mock('./telegram',async importOriginal=>({...await importOriginal<typeof import('./telegram')>(),tgUser:identity,tg:{get initData(){return `dev=${identity.id}`}},api:vi.fn()}))
const server=healthTestServer(identity)
beforeEach(()=>{identity.id=-961;server.clear();sessionStorage.clear();localStorage.clear();vi.mocked(api).mockReset();vi.mocked(api).mockImplementation(server.api)})
afterEach(cleanup)
async function consent(){
 const c=await screen.findByRole('button',{name:'Открыть демо'});expect((c as HTMLButtonElement).disabled).toBe(true)
 fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(c);await screen.findByRole('button',{name:'Добавить анализ'})
}
async function fillLab(value:string,date='2020-03-01',unit='ед.'){
 fireEvent.click(await screen.findByRole('button',{name:'Добавить анализ'}))
 fireEvent.change(screen.getByLabelText('Название показателя'),{target:{value:'Показатель A'}})
 fireEvent.change(screen.getByLabelText('Дата анализа'),{target:{value:date}})
 fireEvent.change(screen.getByLabelText('Результат'),{target:{value}})
 fireEvent.change(screen.getByLabelText('Единица измерения'),{target:{value:unit}})
 fireEvent.change(screen.getByLabelText(/Референс из бланка/),{target:{value:'выдумано'}})
 fireEvent.click(screen.getByRole('button',{name:'Сохранить'}))
}
async function lab(value:string,date:string,unit='ед.'){await fillLab(value,date,unit);await waitFor(()=>expect(screen.queryByRole('button',{name:'Сохранить'})).toBeNull())}
const view=()=>render(<HealthPreview devId={identity.id} onBack={()=>{}}/>)

describe('server-backed local test diary',()=>{
 it('refuses non-dev or mismatching account without requests',()=>{
  const v=render(<HealthPreview devId={1} onBack={()=>{}}/>);expect(screen.getByText(/доступно только в локальном/)).toBeTruthy();expect(api).not.toHaveBeenCalled()
  v.rerender(<HealthPreview devId={-962} onBack={()=>{}}/>);expect(api).not.toHaveBeenCalled()
 })
 it('does not read or upload legacy local data; accepts only explicit versioned consent',async()=>{
  const old=JSON.stringify({consent:true,labs:[{id:'legacy',marker:'Локальный секрет',day:'2020-03-01',value:1,unit:'ед.',reference:''}],supplements:[],intakes:[]})
  sessionStorage.setItem('nextly-health-preview-v1:-961',old);view()
  await screen.findByRole('button',{name:'Открыть демо'});expect(screen.queryByText('Локальный секрет')).toBeNull()
  expect(vi.mocked(api).mock.calls.every(([,init])=>!init?.body)).toBe(true)
  await consent()
  const call=vi.mocked(api).mock.calls.find(([p])=>p==='/api/health-diary/consent')
  expect(JSON.parse(String(call?.[1]?.body))).toEqual({accepted:true,version:'local-test-v1'})
  expect(sessionStorage.getItem('nextly-health-preview-v1:-961')).toBe(old)
 })
 it('separates units and persists server records across refresh and account switches',async()=>{
  const v=view();await consent();await lab('2,5','2020-03-01');await lab('-1','2020-03-02');await lab('100','2020-03-03','другая ед.')
  expect(screen.getByRole('img',{name:'График: Показатель A, ед., 2 записей'})).toBeTruthy();expect(screen.getAllByText('Референс из бланка: выдумано')).toHaveLength(3);expect(sessionStorage.length).toBe(0)
  v.unmount();const w=view();expect(await screen.findAllByText('Референс из бланка: выдумано')).toHaveLength(3)
  identity.id=-962;w.rerender(<HealthPreview devId={-962} onBack={()=>{}}/>);expect(screen.queryByText('Показатель A')).toBeNull();expect(await screen.findByRole('button',{name:'Открыть демо'})).toBeTruthy()
 })
 it('retains the input and does not claim a failed write was saved',async()=>{
  server.seed({});vi.mocked(api).mockImplementation(async(path,init)=>{if(path==='/api/health-diary/labs')throw Error('offline');return server.api(path,init)})
  view();await fillLab('2,5');await screen.findByRole('alert')
  expect((screen.getByLabelText('Результат') as HTMLInputElement).value).toBe('2,5');expect(server.read().labs).toHaveLength(0)
  const posted=vi.mocked(api).mock.calls.find(([p])=>p==='/api/health-diary/labs');expect((posted?.[1]?.headers as Record<string,string>)['X-Health-Consent']).toBe(server.read().consent_id)
 })
 it('exports only on explicit click with the current consent token',async()=>{
  server.seed({labs:[{id:'one',marker:'Тестовый показатель',day:'2020-03-01',value:1,unit:'ед.',reference:''}]})
  const createDescriptor=Object.getOwnPropertyDescriptor(URL,'createObjectURL'),revokeDescriptor=Object.getOwnPropertyDescriptor(URL,'revokeObjectURL')
  const make=vi.fn(()=> 'blob:test-health'),revoke=vi.fn(),click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{})
  Object.defineProperty(URL,'createObjectURL',{configurable:true,value:make});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:revoke})
  try{
   view();fireEvent.click(await screen.findByRole('button',{name:'Данные и конфиденциальность'}));expect(vi.mocked(api).mock.calls.some(([p])=>p.endsWith('/export'))).toBe(false)
   fireEvent.click(screen.getByRole('button',{name:'Экспортировать записи'}));await waitFor(()=>expect(click).toHaveBeenCalledOnce());expect(make.mock.calls).toHaveLength(1)
   const call=vi.mocked(api).mock.calls.find(([p])=>p.endsWith('/export'));expect((call?.[1]?.headers as Record<string,string>)['X-Health-Consent']).toBe(server.read().consent_id)
  }finally{click.mockRestore();if(createDescriptor)Object.defineProperty(URL,'createObjectURL',createDescriptor);else delete (URL as any).createObjectURL;if(revokeDescriptor)Object.defineProperty(URL,'revokeObjectURL',revokeDescriptor);else delete (URL as any).revokeObjectURL}
 })
 it('stores editable supplement schedule with optional time and revokes actual server data',async()=>{
  view();await consent();await lab('5','2020-03-01');fireEvent.click(screen.getByRole('button',{name:'БАДы'}));fireEvent.click(screen.getByRole('button',{name:'Добавить БАД'}))
  fireEvent.change(screen.getByLabelText('Название БАД'),{target:{value:'Добавка A'}});fireEvent.change(screen.getByLabelText('Дозировка за один приём'),{target:{value:'Тестовая порция'}})
  expect((screen.getByRole('button',{name:'Сохранить'}) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button',{name:'Утро'}));fireEvent.click(screen.getByRole('button',{name:'Вечер'}));fireEvent.change(screen.getByLabelText('Утро · время (необязательно)'),{target:{value:'08:15'}});fireEvent.click(screen.getByRole('button',{name:'Сохранить'}))
  expect(await screen.findByRole('button',{name:'Изменить БАД Добавка A'})).toBeTruthy();expect(server.read().supplements[0].times).toEqual({morning:'08:15'})
  fireEvent.click(screen.getByRole('button',{name:'Изменить БАД Добавка A'}));fireEvent.click(screen.getByRole('button',{name:'Вечер'}));fireEvent.click(screen.getByRole('button',{name:'Ночь'}));fireEvent.click(screen.getByRole('button',{name:'Сохранить'}))
  await waitFor(()=>expect(screen.getByLabelText('Ночь: 1')).toBeTruthy());expect(screen.getByLabelText('Вечер: 0')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Изменить БАД Добавка A'}));fireEvent.click(screen.getByRole('button',{name:'Убрать из списка'}));fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Отмена'}));expect(server.read().supplements).toHaveLength(1)
  fireEvent.click(screen.getByRole('button',{name:'Данные и конфиденциальность'}));expect(screen.getByRole('button',{name:'Экспортировать записи'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Отозвать тестовое согласие'}));fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Удалить'}))
  expect(await screen.findByRole('button',{name:'Открыть демо'})).toBeTruthy();expect(server.read().consent).toBe(false);expect(server.read().labs).toHaveLength(0);expect(server.read().supplements).toHaveLength(0)
 })
})
