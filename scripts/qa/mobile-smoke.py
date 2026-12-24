#!/usr/bin/env python3
"""Synthetic Chromium smoke, without Telegram or personal data. After npm run build:
python scripts/qa/mobile-smoke.py [frontend/dist] (Playwright Python + Chromium needed).
"""
import copy, functools, http.server, json, shutil, sys, threading
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

DIST=Path(sys.argv[1] if len(sys.argv)>1 else 'frontend/dist').resolve()
old=json.loads((DIST/'.vite/manifest.json').read_text()); key='index.html' if 'index.html' in old else 'src/main.tsx'
old_entry=old[key]['file']; new_entry=old_entry.removesuffix('.js')+'-qa.js'
new=copy.deepcopy(old); new[key]['file']=new_entry
html=(DIST/'index.html').read_text(); assert '/'+old_entry in html
state={'new':False}
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
    def reply(self,body,kind,status=200):
        self.send_response(status);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(body)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(body)
    def do_GET(self):
        path=urlsplit(self.path).path
        if path in ('/','/index.html'): return self.reply((html.replace('/'+old_entry,'/'+new_entry) if state['new'] else html).encode(),'text/html')
        if path=='/.vite/manifest.json': return self.reply(json.dumps(new if state['new'] else old).encode(),'application/json')
        if path=='/'+new_entry: return self.reply((DIST/old_entry).read_bytes(),'application/javascript')
        if path.startswith('/api/'): return self.reply(b'{"detail":"Synthetic guest test"}','application/json',503)
        super().do_GET()
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(DIST)))
threading.Thread(target=server.serve_forever,daemon=True).start(); base=f'http://127.0.0.1:{server.server_port}'
labels=['Главная','Питание','Тренировки','Прогресс','Профиль'];results=[]
def ready(p): p.get_by_role('navigation',name='Основная навигация').wait_for(timeout=40000)
def overflow(p): return p.evaluate('Math.max(0,document.documentElement.scrollWidth-window.innerWidth)')
def tab(p,label):
    p.get_by_role('navigation',name='Основная навигация').get_by_role('button',name=label,exact=True).click(timeout=15000)
    p.wait_for_function("label=>document.querySelector('.nav button[aria-current=page]')?.getAttribute('aria-label')===label && document.querySelector('.screen')",arg=label,timeout=40000)
    expected={
        'Главная':p.get_by_role('region',name='Прогресс дня'),
        'Питание':p.get_by_role('heading',name='КБЖУ за сегодня'),
        'Тренировки':p.get_by_role('button',name='Программы'),
        'Прогресс':p.get_by_role('heading',name='Прогресс',exact=True),
        'Профиль':p.get_by_text('Уровень 1',exact=True),
    }
    expected[label].first.wait_for(timeout=40000)
    p.wait_for_timeout(120)
def shell(p,entry): p.wait_for_function("async entry=>{const r=await(await caches.open('nextly-shell-v2')).match('/');return r&&(await r.text()).includes(entry)}",arg=entry,timeout=90000)
try:
    with sync_playwright() as pw:
        exe=shutil.which('chromium') or shutil.which('google-chrome');assert exe
        browser=pw.chromium.launch(executable_path=exe,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'],headless=True)
        for width,height in [(320,568),(390,844),(430,932)]:
            state['new']=False
            c=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=3,is_mobile=True,has_touch=True)
            c.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
            p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
            p.goto(base+'/',wait_until='domcontentloaded',timeout=40000);ready(p);p.wait_for_timeout(400)
            cold=p.evaluate("() => performance.getEntriesByType('resource').filter(r=>r.name.startsWith(location.origin)).reduce((x,r)=>({requests:x.requests+1,encodedBytes:x.encodedBytes+r.encodedBodySize}),{requests:0,encodedBytes:0})")
            widths={}
            for label in labels:
                tab(p,label);widths[label]=overflow(p);assert widths[label]<=1,(width,label,widths[label])
            tab(p,'Главная')
            if width==390:
                shell(p,old_entry);p.wait_for_function('!!navigator.serviceWorker.controller',timeout=20000)
                state['new']=True;p.evaluate("window.dispatchEvent(new Event('online'))");p.wait_for_timeout(250);p.evaluate("window.dispatchEvent(new Event('online'))")
                p.get_by_text('Доступна новая версия NEXTLY').wait_for(timeout=20000)
                assert p.evaluate('document.querySelector("script[type=module][src]").getAttribute("src")')=='/'+old_entry
                p.get_by_role('button',name='Обновить',exact=True).click();ready(p)
                p.wait_for_function("entry=>document.querySelector('script[type=module][src]')?.getAttribute('src')===entry",arg='/'+new_entry,timeout=40000);shell(p,new_entry)
                assert not p.get_by_text('Доступна новая версия NEXTLY').is_visible()
                c.set_offline(True);p.reload(wait_until='domcontentloaded',timeout=40000);ready(p);tab(p,'Тренировки');p.get_by_role('button',name='Программы').wait_for(timeout=40000)
                assert not p.evaluate("async()=> (await Promise.all((await caches.keys()).map(async n=>(await(await caches.open(n)).keys()).map(r=>new URL(r.url).pathname)))).flat().filter(p=>p.startsWith('/api/'))")
                c.set_offline(False)
            assert not errors,(width,errors)
            results.append({'viewport':[width,height],'coldPublicResourceTiming':cold,'overflowPx':widths,'pageErrors':len(errors),'staleAndOfflineChecked':width==390});c.close()
        browser.close()
finally: server.shutdown();server.server_close()
print(json.dumps(results,ensure_ascii=False,indent=2))
