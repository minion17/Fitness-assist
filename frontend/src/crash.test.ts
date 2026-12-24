import {expect,test,vi} from 'vitest'
import {api} from './telegram'
import {crashKind,reportCrash} from './crash'
vi.mock('./telegram',()=>({api:vi.fn(async()=>({ok:true})),postJson:(body:unknown)=>({body:JSON.stringify(body)}),tg:{initData:'test'}}))
test('raw user message and stack not sent; fixed categories dedupe',()=>{const e=new TypeError('имя, лаборатория: private medical result');e.stack='https://example.org/?initData=SENSITIVE';reportCrash(e,'render');reportCrash(new TypeError('иная запись'),'render');expect(api).toHaveBeenCalledOnce();expect(api).toHaveBeenCalledWith('/api/client-error',{body:JSON.stringify({message:'TypeError',where:'render',stack:'',build:''})});const arbitrary=new Error('secret');arbitrary.name='private-value';expect(crashKind(arbitrary,'promise')).toBe('UnknownError');expect(crashKind('a secret','resource')).toBe('ResourceError')})
