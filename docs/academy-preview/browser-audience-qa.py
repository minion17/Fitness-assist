import os,sys,json
from pathlib import Path
from urllib.request import Request, build_opener, ProxyHandler
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
assert os.environ.get('NEXTLY_ACADEMY_QA_SYNTHETIC')=='1', 'Confirm isolated synthetic DB'
BASE=os.environ.get('NEXTLY_ACADEMY_QA_URL','http://127.0.0.1:55149')
assert urlparse(BASE).hostname in ('127.0.0.1','localhost','::1'),'Loopback only'
OUT=Path(os.environ.get('NEXTLY_ACADEMY_QA_OUT','/tmp/nextly-academy-audience'));OUT.mkdir(parents=True,exist_ok=True)
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from backend.core.academy_guides import GUIDE_EXAMS
from backend.core.academy_content import question
opener=build_opener(ProxyHandler({}))
def req(path,uid,method='GET',body=None):
    with opener.open(Request(BASE+path,method=method,headers={'Authorization':f'tma dev={-uid}','Content-Type':'application/json','X-Timezone':'Asia/Yekaterinburg'},data=json.dumps(body).encode() if body is not None else None),timeout=30) as r:
        return json.load(r)
def seed(uid,theme):
    req('/api/auth',uid,'POST')
    req('/api/consent',uid,'POST',{'health':False})
    req('/api/profile',uid,'PUT',{'sex':'male','birth_year':1998,'height_cm':180,'weight_kg':90,'activity':'moderate','goal':'fat_loss'})
    req('/api/settings',uid,'PUT',{'theme':theme,'accent':'#a78bfa'})
def snapshot(page, name, selector=None):
    if selector:
        page.locator(selector).first.screenshot(path=str(OUT/(name+'.png')),animations='disabled')
    else:
        page.screenshot(path=str(OUT/(name+'.png')),animations='disabled')
def geometry(p):
    return p.evaluate("""()=>({width:innerWidth,screen:document.documentElement.scrollWidth,
    dialog:document.querySelector('.academy-overlay').scrollWidth, local:[...document.querySelectorAll('.guide-poster-copy,.guide-section-heading,.guide-points,.guide-practice,.guide-practice-option')].filter(e=>e.offsetWidth&&e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth])})""")
titles=[('training','Тело, которое не подводит'),('recovery','Энергия, а не выгорание'),('nutrition','Питание, которым ты управляешь')]
errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
    for k,(w,t) in enumerate([(width,theme) for width in (320,390,430,1024) for theme in ('dark','light')]):
        uid=970+k; seed(uid,t); case=f'{w}-{t}'
        ctx=browser.new_context(viewport={'width':w,'height':844},device_scale_factor=1,has_touch=w<500,is_mobile=w<500,timezone_id='Asia/Yekaterinburg',color_scheme=t,reduced_motion='reduce')
        ctx.route('https://telegram.org/**',lambda r:r.abort())
        p=ctx.new_page();p.set_default_timeout(12000)
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('response',lambda r:errors.append(f"{r.status} {r.url}") if '/api/' in r.url and r.status>=500 else None)
        p.goto(BASE+f'/?dev={uid}&open=academy',wait_until='domcontentloaded')
        p.get_by_role('button',name=titles[0][1],exact=True).wait_for(timeout=30000)
        snapshot(p,case+'-catalog')
        for course,title in titles:
            p.get_by_role('button',name=title,exact=True).click()
            p.get_by_role('article',name=title).wait_for()
            p.locator('.guide-scene-poster').first.wait_for()
            assert p.locator('.guide-scene-poster').first.evaluate('(im)=>im.decode().then(()=>im.naturalWidth)')==1024
            geo=geometry(p)
            assert geo['screen']<=w+1 and geo['dialog']<=w+1 and not geo['local'], (case,course,geo)
            snapshot(p,case+'-'+course+'-hero')
            if w==390: snapshot(p,case+'-'+course+'-points','.guide-section:first-of-type')
            choice=p.locator('.guide-practice input').first
            p.locator('.guide-practice-option').first.scroll_into_view_if_needed()
            # keyboard selection on desktop; touch/click mobile
            if w>=500:
                choice.focus();choice.press('Space')
            else:
                p.locator('.guide-practice-option').first.click()
            assert p.locator('.guide-practice-result').inner_text().startswith('Что скажет NEX')
            snapshot(p,case+'-'+course+'-practice','.guide-practice')
            # Practice is explicitly ungraded and makes no ledger entry.
            _=req('/api/academy',uid)
            assert _['completed_count']==0
            assert req('/api/economy/activate',uid,'POST')['pending']==0
            if course=='nutrition':
                p.get_by_role('button',name='Без подсчёта калорий').click()
                p.get_by_role('button',name='Без подсчёта калорий').wait_for()
                p.wait_for_function("document.querySelector('.guide-mode [aria-pressed=true]').textContent==='Без подсчёта калорий'")
                assert 'ккал' not in p.locator('.guide-article').inner_text()
            p.get_by_role('button',name='Назад',exact=True).click()
            p.get_by_role('button',name=titles[0][1],exact=True).wait_for()
            print(case,course,'PASS',geo,flush=True)
        if k==0:
            # Browser uses actual server grading. First passing attempt awards once;
            # practice choices themselves make no calls to the assessment API.
            p.get_by_role('button',name=titles[0][1],exact=True).click()
            p.get_by_role('button',name='Проверить знания').click()
            at=req('/api/academy/exams/start',uid,'POST',{'course_id':'training','mode':'standard','guide':True})
            for q in at['questions']:
                correct=question(q['id'])['correct']
                p.locator(f'input[name="{q["id"]}"][value="{correct}"]').check()
            p.get_by_role('button',name='Проверить ответы').click()
            p.get_by_text('+5 алмазов',exact=True).wait_for()
            assert req('/api/economy/activate',uid,'POST')['pending']==5
            snapshot(p,case+'-exam-awarded')
            p.get_by_role('button',name='Назад',exact=True).click()
            p.get_by_role('button',name='Повторить проверку знаний').click()
            at=req('/api/academy/exams/start',uid,'POST',{'course_id':'training','mode':'standard','guide':True})
            for q in at['questions']:
                correct=question(q['id'])['correct']
                p.locator(f'input[name="{q["id"]}"][value="{correct}"]').check()
            p.get_by_role('button',name='Проверить ответы').click()
            p.get_by_text('Знак уже получен',exact=True).wait_for()
            assert req('/api/economy/activate',uid,'POST')['pending']==5
            print('auth exam award, retry no duplicate PASS',flush=True)
            p.get_by_role('button',name='Выйти из Академии').click()
            p.get_by_role('navigation',name='Основная навигация').get_by_role('button',name='Профиль',exact=True).click()
            p.get_by_role('button',name='Академия NEX',exact=False).click()
            p.get_by_role('button',name=titles[0][1],exact=True).wait_for()
            p.get_by_role('button',name=titles[1][1],exact=True).click()
            p.get_by_role('article',name=titles[1][1]).wait_for()
            p.get_by_role('button',name='Выйти из Академии').click()
            p.get_by_role('button',name='Академия NEX',exact=False).wait_for()
            print('Profile to Academy and return PASS',flush=True)
        ctx.close()
    browser.close()
assert not errors,errors
print('ALL 24 responsive guide configurations passed, no JS/5xx errors')
