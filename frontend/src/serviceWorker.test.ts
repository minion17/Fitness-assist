import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect,test,vi } from 'vitest'
const ORIGIN='https://nextly.test'
const html=(build:string)=>new Response(`<html><script type="module" crossorigin src="/assets/index-${build}.js"></script></html>`,{headers:{'Content-Type':'text/html'}})
const asset=(body:string)=>new Response(body,{headers:{'Content-Type':'application/javascript'}})
const manifest=(build:string)=>new Response(JSON.stringify({'index.html':{file:`assets/index-${build}.js`,isEntry:true,css:[`assets/index-${build}.css`]},'src/Lazy.tsx':{file:`assets/Lazy-${build}.js`,isDynamicEntry:true}}),{headers:{'Content-Type':'application/json'}})
function setup(){
 const handlers=new Map<string,(e:any)=>void>(),stores=new Map<string,Map<string,Response>>()
 const key=(req:any)=>new URL(typeof req==='string'?req:req.url,ORIGIN).href
 const lookup=(name:string)=>{if(!stores.has(name))stores.set(name,new Map());return stores.get(name)!}
 const found=(name:string,req:any,o?:{ignoreSearch?:boolean})=>o?.ignoreSearch?[...lookup(name).keys()].find(k=>k.split('?')[0]===key(req).split('?')[0]):key(req)
 const caches={open:async(name:string)=>({match:async(req:any,o?:{ignoreSearch?:boolean})=>lookup(name).get(found(name,req,o)??'')?.clone(),put:async(req:any,res:Response)=>{lookup(name).set(key(req),res.clone())},delete:async(req:any,o?:{ignoreSearch?:boolean})=>lookup(name).delete(found(name,req,o)??''),keys:async()=>[...lookup(name).keys()].map(url=>({url}))}),keys:async()=>[...stores.keys()],delete:async(name:string)=>stores.delete(name)}
 let build='a',mode:'online'|'offline'|'broken'|'mismatch'|'broken-mascot'='online'
 const fetch=vi.fn(async(req:any)=>{const path=new URL(key(req)).pathname;if(mode==='offline')throw new Error('offline');if(path==='/')return html(build);if(path==='/.vite/manifest.json')return manifest(mode==='mismatch'?'other':build);if(mode==='broken-mascot'&&path==='/images/nex/white/rest-still.webp')return new Response('unavailable',{status:503});if(mode==='broken'&&path===`/assets/Lazy-${build}.js`)return new Response('unavailable',{status:503});return asset(path)})
 const self={location:{origin:ORIGIN},clients:{claim:async()=>{}},skipWaiting:vi.fn(),addEventListener:(name:string,handler:(e:any)=>void)=>handlers.set(name,handler)}
 runInNewContext(readFileSync('public/sw.js','utf8'),{self,caches,fetch,URL,Response,AbortController,setTimeout,clearTimeout,console})
 async function navigate(path:string,options:{method?:string;mode?:string;auth?:boolean}={}){const promises:Promise<unknown>[]=[];let response:Promise<Response>|undefined;handlers.get('fetch')!({request:{url:new URL(path,ORIGIN).href,method:options.method??'GET',mode:options.mode??'navigate',headers:{has:(name:string)=>name==='authorization'&&!!options.auth}},respondWith:(r:Promise<Response>)=>{response=r},waitUntil:(r:Promise<unknown>)=>promises.push(r)});const res=await response;await Promise.all(promises);return res}
 return {caches,fetch,navigate,mode:(v:typeof mode)=>mode=v,build:(v:string)=>build=v,activate:async()=>{const p:Promise<unknown>[]=[];handlers.get('activate')!({waitUntil:(t:Promise<unknown>)=>p.push(t)});await Promise.all(p)}}
}
const text=(r:Response|undefined)=>r?.text()
test('online navigation stages hashes; cached hash is not fetched again; offline coherent shell',async()=>{const s=setup();expect(await text(await s.navigate('/?open=workout&dev=1'))).toContain('index-a.js');expect(await text(await(await s.caches.open('nextly-shell-v2')).match('/'))).toContain('index-a.js');expect(await text(await(await s.caches.open('nextly-assets-v2')).match('/assets/Lazy-a.js'))).toBe('/assets/Lazy-a.js');const n=s.fetch.mock.calls.length;expect(await text(await s.navigate('/assets/Lazy-a.js',{mode:'cors'}))).toBe('/assets/Lazy-a.js');expect(s.fetch.mock.calls.length).toBe(n);s.mode('offline');expect(await text(await s.navigate('/'))).toContain('index-a.js')})
test('partial rollout or manifest mismatch keeps prior offline shell; old open assets survive update',async()=>{const s=setup();await s.navigate('/');s.build('b');s.mode('broken');expect(await text(await s.navigate('/'))).toContain('index-b.js');s.mode('offline');expect(await text(await s.navigate('/'))).toContain('index-a.js');s.mode('mismatch');await s.navigate('/');s.mode('offline');expect(await text(await s.navigate('/'))).toContain('index-a.js');s.mode('online');await s.navigate('/');s.mode('offline');expect(await text(await s.navigate('/'))).toContain('index-b.js');expect(await text(await s.navigate('/assets/Lazy-a.js',{mode:'cors'}))).toBe('/assets/Lazy-a.js')})
test('bypass API, arbitrary navigation, authorized requests, cross origin; no cache purge',async()=>{const s=setup();await s.navigate('/');await(await s.caches.open('unrelated')).put('/private',asset('unrelated'));for(const path of ['/api/health','/health','https://outside.test/','/profile','/images/private.webp?token=secret','/assets/private.js?token=secret'])expect(await s.navigate(path)).toBeUndefined();expect(await s.navigate('/assets/private.js',{mode:'cors',auth:true})).toBeUndefined();expect(await s.navigate('/images/private.webp',{method:'POST',mode:'cors'})).toBeUndefined();await s.activate();expect(await text(await(await s.caches.open('unrelated')).match('/private'))).toBe('unrelated')})
test('legacy fallback serves recognized app shell, not arbitrary health/body HTML',async()=>{const s=setup(),legacy=await s.caches.open('setly-shell-v1');await legacy.put('/',new Response('<html>unrelated</html>',{headers:{'Content-Type':'text/html'}}));s.mode('offline');expect((await s.navigate('/'))?.type).toBe('error');await legacy.put('/',html('legacy'));expect(await text(await s.navigate('/'))).toContain('index-legacy.js')})

test('critical 4 stills warm best-effort; unavailable image never prevents offline shell',async()=>{const s=setup();s.mode('broken-mascot');await s.navigate('/');const media=await s.caches.open('nextly-media-v2');expect(await media.match('/images/nex/white/calm-still.webp')).toBeTruthy();expect(await media.match('/images/nex/white/rest-still.webp')).toBeUndefined();expect(s.fetch.mock.calls.some(([r])=>typeof r==='string'&&r==='/images/nex/white/calm.webp')).toBe(false);s.mode('offline');expect(await text(await s.navigate('/'))).toContain('index-a.js')})

test('a redrawn Nex shows at once, is kept once, and the saved one still serves offline',async()=>{
 const s=setup(),nex='/images/nex/white/eating.webp',get=(v:string)=>s.navigate(`${nex}?v=${v}`,{mode:'no-cors'}).then(text)
 const media=await s.caches.open('nextly-media-v2');await media.put(nex,asset('old picture'))
 expect(await get('new1')).toBe(nex) // from the server, not the saved old picture
 expect((await media.keys()).filter(k=>k.url.includes('eating'))).toHaveLength(1)
 const n=s.fetch.mock.calls.length;await get('new1');expect(s.fetch.mock.calls.length).toBe(n)
 s.mode('offline');expect(await get('new2')).toBe(nex)
})
