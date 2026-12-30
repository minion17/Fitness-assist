from playwright.sync_api import sync_playwright
import urllib.request,json,os
base='http://127.0.0.1:5189'
headers={'Authorization':'tma dev=-987','X-Timezone':'UTC','Content-Type':'application/json'}
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or '/tmp/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for w,h in [(320,780),(430,932)]:
  for theme in ('light','dark'):
   with urllib.request.urlopen(urllib.request.Request(base+'/api/settings',method='PUT',headers=headers,data=json.dumps({'theme':theme}).encode())) as r:assert r.status==200
   ctx=b.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=True,is_mobile=True,timezone_id='UTC')
   p=ctx.new_page();p.route('https://telegram.org/**',lambda r:r.abort())
   p.goto(base+'/?dev=987&open=coach');p.locator('.economy-panel').wait_for()
   p.get_by_role('button',name='Последовательность NEX').click();p.get_by_role('heading',name='NEX Sequence').wait_for();p.wait_for_timeout(1200)
   for inset in (0,34):
    style=p.add_style_tag(content=f'main.screen{{padding-bottom:{108+inset}px!important}}.nav{{padding-bottom:{12+inset}px!important}}')
    p.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)');p.wait_for_timeout(350)
    f=p.locator('.nex-sequence-footer').bounding_box();n=p.locator('.nav-inner').bounding_box()
    assert f['y']+f['height']<=n['y']+1,(w,theme,inset,f,n)
    style.evaluate('e=>e.remove()')
   print(f'{w}-{theme}: entire arcade footer visible at max scroll, 0/34px inset PASS',flush=True)
   ctx.close()
 b.close()
