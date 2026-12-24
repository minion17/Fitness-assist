import {afterEach,expect,test,vi} from 'vitest'
const signed=(id:number)=>new URLSearchParams({user:JSON.stringify({id,first_name:'Test'}),auth_date:'1',hash:'a'.repeat(64)}).toString()
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules()})
test('derive local owner from credential payload, never display metadata; dev only localhost',async()=>{
 const {userFromInitData}=await import('./telegram')
 expect(userFromInitData(signed(123),'app.example')?.id).toBe(123)
 expect(userFromInitData(signed(123)+'&user='+encodeURIComponent(JSON.stringify({id:456})),'app.example')).toBeUndefined()
 expect(userFromInitData(signed(-1),'app.example')).toBeUndefined()
 expect(userFromInitData('dev=-2','localhost')?.id).toBe(-2)
 expect(userFromInitData('dev=-2','app.example')).toBeUndefined()
})
test('account deletion drains signed requests and invalidates document',async()=>{
 vi.resetModules();const initData=signed(123),webApp={initData,initDataUnsafe:{user:{id:456}}}
 vi.stubGlobal('Telegram',{WebApp:webApp})
 let finish!:(value:Response)=>void
 const fetchMock=vi.fn().mockImplementationOnce(()=>new Promise<Response>(resolve=>{finish=resolve})).mockResolvedValueOnce(new Response(null,{status:204}))
 vi.stubGlobal('fetch',fetchMock)
 const app=await import('./telegram');expect(app.tgUser?.id).toBe(123)
 const pending=app.api('/api/profile');webApp.initData=signed(456)
 const deletion=app.api('/api/account',{method:'DELETE'})
 await expect(app.api('/api/workout-logs')).rejects.toMatchObject({status:503})
 expect(fetchMock).toHaveBeenCalledTimes(1);finish(new Response('{}',{status:200}));await pending;await deletion
 expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('tma '+initData)
 expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('tma '+initData)
 expect(fetchMock.mock.calls[1][1].cache).toBe('no-store')
 expect(app.tgUser).toBeUndefined();await expect(app.api('/api/profile')).rejects.toMatchObject({status:401})
 expect(fetchMock).toHaveBeenCalledTimes(2)
})

test('public fetch bypasses any stale pre-upgrade HTTP cache',async()=>{
 const fetchMock=vi.fn().mockResolvedValue(new Response('[]',{status:200}));vi.stubGlobal('fetch',fetchMock)
 const {publicGet}=await import('./telegram');await publicGet('/api/exercises')
 expect(fetchMock).toHaveBeenCalledWith('/api/exercises',{cache:'no-store'})
})
