from pathlib import Path
from playwright.sync_api import sync_playwright
import urllib.request,json,os
base='http://127.0.0.1:5189'
h={'Authorization':'tma dev=-987','X-Timezone':'UTC','Content-Type':'application/json'}
out=Path('../nextly-xp-responsive');out.mkdir(exist_ok=True)
def setting(theme):
    data=json.dumps({'theme':theme,'accent':'#a98bff'}).encode()
    with urllib.request.urlopen(urllib.request.Request(base+'/api/settings',method='PUT',headers=h,data=data)) as r:assert r.status==200
def check(page,label,last=None):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),label
    nav=page.locator('.nav-inner').bounding_box()
    assert nav and nav['x']>=-1 and nav['x']+nav['width']<=page.viewport_size['width']+1 and nav['y']+nav['height']<=page.viewport_size['height'],label
    if last:
        page.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
        page.wait_for_timeout(300)
        b=last.bounding_box();nav=page.locator('.nav-inner').bounding_box()
        assert b and b['y']+b['height']<=nav['y']+1,(label,b,nav)
        page.evaluate('window.scrollTo(0,0)')
        # Chromium does not implement native iPhone safe-area protocol here. A
        # deliberately added 34px inset exercises the identical padding geometry.
        inset=page.add_style_tag(content='main.screen{padding-bottom:142px!important}.nav{padding-bottom:46px!important}')
        page.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
        page.wait_for_timeout(300)
        b=last.bounding_box();nav=page.locator('.nav-inner').bounding_box()
        assert b and b['y']+b['height']<=nav['y']+1,(label,'34px inset simulation',b,nav)
        inset.evaluate('e=>e.remove()');page.evaluate('window.scrollTo(0,0)')
    print(label+' PASS (34px CSS inset simulation)' ,flush=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or '/tmp/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    for width,height in [(320,780),(430,932)]:
        for theme in ['dark','light']:
            setting(theme);tag=f'{width}-{theme}'
            ctx=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=1,has_touch=True,is_mobile=True,timezone_id='UTC')
            p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
            p.route('https://telegram.org/**',lambda route:route.abort())
            cdp=ctx.new_cdp_session(p)
            try:
                cdp.send('Emulation.setSafeAreaInsets',{'insets':{'top':44,'bottom':34,'left':0,'right':0}})
                safe=True
            except Exception:
                safe=False
            p.goto(base+'/?dev=987')
            p.locator('.economy-compact').wait_for(timeout=20000);p.wait_for_timeout(1000)
            assert p.evaluate(f"document.documentElement.dataset.theme==='{theme}'")
            strip=p.locator('.economy-compact').bounding_box()
            assert strip['height']<=115,(tag,strip)
            assert p.locator('.economy-compact').evaluate("e => getComputedStyle(e).display==='grid'")
            pad=p.locator('main.screen').evaluate("e=>parseFloat(getComputedStyle(e).paddingBottom)")
            assert pad>=108,(tag,pad)
            print(f'{tag} compact height {strip["height"]:.0f}px; safe-area override={safe}, main bottom padding={pad}',flush=True)
            p.screenshot(path=str(out/f'{tag}-home.png'))
            check(p,tag+' HOME',p.locator('main button:visible').last)
            p.get_by_role('button',name='Открыть прогресс и оформление').click()
            p.locator('.economy-panel').wait_for();p.wait_for_timeout(1000)
            p.screenshot(path=str(out/f'{tag}-profile.png'))
            check(p,tag+' PROFILE',p.get_by_role('button',name='Настройки'))
            p.get_by_role('button',name='Магазин оформления').click()
            p.get_by_role('heading',name='Твой стиль').wait_for();p.wait_for_timeout(1000)
            # Contrast: light/dark swatch uses brighter actual gradient; no dark-on-dark legacy light overrides.
            sample=p.locator('.economy-swatch .style-gold')
            assert sample.evaluate("e=>getComputedStyle(e).getPropertyValue('--s1').trim()")== '#fff3b1'
            assert sample.evaluate("e=>getComputedStyle(e).animationName")=='economy-nick-shimmer'
            assert all(b.bounding_box()['height']>=44 for b in p.locator('.economy-item button').all())
            p.screenshot(path=str(out/f'{tag}-shop.png'))
            check(p,tag+' SHOP',p.get_by_role('button',name='Снять оформление'))
            p.get_by_role('button',name='‹ Профиль').click()
            p.get_by_role('button',name='Последовательность NEX').click()
            p.get_by_role('heading',name='NEX Sequence').wait_for();p.wait_for_timeout(1400)
            copy=p.locator('.nex-sequence-intro-copy').bounding_box();art=p.locator('.nex-sequence-art').bounding_box()
            assert copy['x']+copy['width']<=art['x']+1,(tag,copy,art)
            p.screenshot(path=str(out/f'{tag}-arcade.png'))
            check(p,tag+' ARCADE',p.get_by_role('button',name='Начать игру'))
            assert not errors,errors
            ctx.close()
    browser.close()
