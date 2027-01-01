import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,expect,test,vi} from 'vitest'
import ProgramArchivePanel from './ProgramArchivePanel'
import {api} from './telegram'
vi.mock('./telegram',()=>({api:vi.fn()}))
afterEach(()=>{cleanup();vi.clearAllMocks()})
test('restores a saved plan through a separate archive call without selecting it',async()=>{
 const restored={id:3,name:'Старый план',days:[]}
 vi.mocked(api).mockImplementation(async(path)=>path.endsWith('/restore')?restored:[{id:3,name:'Старый план',days_per_week:2}])
 const onRestore=vi.fn()
 render(<ProgramArchivePanel onRestore={onRestore}/>)
 expect(api).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:/Архив программ/}))
 fireEvent.click(await screen.findByRole('button',{name:'Вернуть: Старый план'}))
 await waitFor(()=>expect(onRestore).toHaveBeenCalledWith(restored))
 expect(api).toHaveBeenCalledWith('/api/programs/3/restore',{method:'POST'})
 expect(screen.getByText('В архиве пока нет программ.')).toBeTruthy()
})
