"""Baseline/verification of genuine NEXTLY UI. Local synthetic accounts only.
Usage in disposable DEV_AUTH=1 local preview with seeded demo catalog.
A separate optional signed-test-token server covers actual FREE/PRO entitlement.
"""
import json, os, re, time, urllib.request, urllib.error, hmac, hashlib, subprocess
from pathlib import Path
from urllib.parse import urlparse,urlencode
from playwright.sync_api import sync_playwright
BASE=os.environ.get('UX_BASE','http://127.0.0.1:5197')
FREE=os.environ.get('UX_FREE_BASE','http://127.0.0.1:5198')
assert all(urlparse(s).hostname in ('127.0.0.1','localhost') for s in (BASE,FREE))
OUT=Path(os.getenv('UX_OUT','../ux-audit-baseline'));OUT.mkdir(parents=True,exist_ok=True)
START=int(os.getenv('UX_DEV_START','940'));assert 200<=START<=990
TZ='Asia/Yekaterinburg'
BASE_PROFILE={'sex':'female','birth_year':1997,'height_cm':168,'weight_kg':78,'activity':'light','goal':'weight_loss','experience':'beginner','place':'home','equipment':['bodyweight'],'sessions_per_week':3,'session_minutes':30,'target_weight_kg':72}
ADVANCED={**BASE_PROFILE,'sex':'male','height_cm':185,'weight_kg':90,'activity':'high','goal':'muscle_gain','experience':'advanced','place':'gym','equipment':['barbell','bench','dumbbells','pullup_bar','cable_machine','machine'],'sessions_per_week':4,'session_minutes':60,'target_weight_kg':95}
HOME={**BASE_PROFILE,'sex':'male','birth_year':2000,'height_cm':177,'weight_kg':74,'activity':'moderate','goal':'maintenance','equipment':['bodyweight','band'],'sessions_per_week':2,'session_minutes':30,'target_weight_kg':74}
HEALTH={**BASE_PROFILE,'sex':'female','weight_kg':70,'target_weight_kg':66,'allergies':['nuts'],'injury':'knees','sleep_hours':7,'stress':'moderate','meals_per_day':3}
RESULTS=[];ISSUES=[]
def req(path,dev=None,method='GET',data=None,base=BASE,auth=None):
    auth=auth or f'dev={-dev}'
    r=urllib.request.Request(base+path,method=method,headers={'Authorization':'tma '+auth,'X-Timezone':TZ,'Content-Type':'application/json'},data=json.dumps(data).encode() if data is not None else None)
    with urllib.request.urlopen(r,timeout=35) as res:
        text=res.read()
        return json.loads(text) if text else None
def seed(dev,p,health=False,theme='dark'):
    req('/api/auth',dev,'POST')
    req('/api/consent',dev,'POST',{'health':health})
    req('/api/profile',dev,'PUT',p)
    req('/api/settings',dev,'PUT',{'theme':theme,'accent':'#a98bff'})
def info(p):
    return {'url':p.url,'screen':p.locator('main[data-screen]').first.get_attribute('data-screen') if p.locator('main[data-screen]').count() else None,
            'text':p.locator('body').inner_text()[:1600],
            'buttons':[x for x in p.get_by_role('button').all_text_contents()[:40]]}
def dismiss_rewards(p):
    for _ in range(4):
        b=p.get_by_role('button',name='Отлично',exact=True)
        if b.count() and b.first.is_visible():
            b.first.click();p.wait_for_timeout(300)
        else:break
def nav(p,label):
    dismiss_rewards(p)
    p.get_by_role('navigation',name='Основная навигация').get_by_role('button',name=label,exact=True).click()
    p.locator(f'main[data-screen="{dict(Главная="home",Питание="food",Тренировки="workouts",Прогресс="progress",Профиль="profile")[label]}"]').wait_for()
    p.wait_for_timeout(180)
def hit(p,selector):
    item=p.locator(selector).first
    item.scroll_into_view_if_needed()
    return item.evaluate('e=>{const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!t&&(t===e||e.contains(t))}')
def shot(p,case,step,full=False):
    p.screenshot(path=str(OUT/f'{case}-{step}.png'),full_page=full)
def geometry(p,case,step):
    m=p.evaluate("""()=>({vw:innerWidth,scroll:document.documentElement.scrollWidth,main:document.querySelector('main')?.scrollWidth,body:document.body.scrollWidth,alerts:[...document.querySelectorAll('[role=alert]')].filter(e=>e.getClientRects().length).map(e=>e.textContent.trim().slice(0,200)),last:[...document.querySelectorAll('main button:not([disabled])')].filter(e=>e.getClientRects().length).slice(-1).map(e=>e.textContent.trim().slice(0,70))})""")
    if max(m.get('scroll') or 0,m.get('body') or 0)>m['vw']+1:
        ISSUES.append({'case':case,'step':step,'kind':'horizontal_overflow','metrics':m})
    return m
def check_step(p,case,step,fn):
    try:
        value=fn()
        RESULTS.append({'case':case,'step':step,'status':'PASS','detail':value})
        print('PASS',case,step,flush=True)
        return True
    except Exception as e:
        details=info(p);shot(p,case,'FAIL-'+step)
        RESULTS.append({'case':case,'step':step,'status':'FAIL','error':str(e)[:900],'detail':details})
        print('FAIL',case,step,str(e)[:500],flush=True)
        return False

# Real local Telegram behavior substitute: only host lifecycle/backstack APIs;
# backend, auth, persistence and application code are real. No paid or external calls.
MOCK="""(init=>{let back=null;const web={initData:init||'',initDataUnsafe:{},colorScheme:'dark',ready(){},expand(){},onEvent(){},offEvent(){},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},disableVerticalSwipes(){},enableClosingConfirmation(){},disableClosingConfirmation(){},BackButton:{show(){window.__backVisible=true},hide(){window.__backVisible=false},onClick(cb){back=cb},offClick(cb){if(back===cb)back=null}}};window.Telegram={WebApp:web};window.__tgBack=()=>{if(back)back()};})"""
def context(b,width,theme='dark',touch=True,auth=''):
    ctx=b.new_context(viewport={'width':width,'height':844},device_scale_factor=1,has_touch=touch,is_mobile=touch,timezone_id=TZ,color_scheme=theme,reduced_motion='reduce')
    ctx.route('**/telegram-web-app.js',lambda r:r.abort())
    ctx.route('https://telegram.org/**',lambda r:r.abort())
    ctx.route('**/api/exercises/*/image**',lambda r:r.abort()) # exclude remote fallback imagery, local assets remain real
    ctx.add_init_script(MOCK+'('+json.dumps(auth)+')')
    p=ctx.new_page(); p.set_default_timeout(7000)
    p.on('pageerror',lambda e:ISSUES.append({'kind':'pageerror','message':str(e),'url':p.url}))
    return ctx,p
def enter(p,dev,where=''):
    p.goto(BASE+f'/?dev={dev}'+(f'&open={where}' if where else ''),wait_until='domcontentloaded')
def boot(p,dev,where=''):
    enter(p,dev,where);p.get_by_role('navigation',name='Основная навигация').wait_for(timeout=25000)
    p.wait_for_timeout(250);dismiss_rewards(p)
def all_tabs(p,case):
    outcomes={}
    for label in ['Главная','Питание','Тренировки','Прогресс','Профиль']:
        nav(p,label);m=geometry(p,case,label);shot(p,case,label)
        assert p.get_by_role('navigation',name='Основная навигация').locator('button[aria-current=page]').count()==1
        outcomes[label]=m
    return outcomes
def onboarding(p,d):
    enter(p,d)
    p.locator('.consent,.questionnaire').first.wait_for(timeout=25000)
    if p.locator('.consent').count():
        p.get_by_text('Согласен на обработку персональных данных',exact=True).click()
        p.get_by_role('button',name='Продолжить',exact=True).click()
    p.locator('.basic-q').wait_for()
    assert p.locator('.basic-q-heading').get_by_text('О тебе',exact=False).count()
    p.get_by_role('button',name='Продолжить',exact=True).click();assert p.get_by_text('Выбери пол',exact=True).is_visible()
    p.get_by_role('button',name='Женский',exact=True).click()
    for k,v in [('Год рождения','1997'),('Рост','168'),('Вес','78')]:p.get_by_label(k,exact=True).fill(v)
    p.get_by_role('button',name='Продолжить',exact=True).click()
    p.get_by_role('button',name='Снизить вес',exact=True).click();p.get_by_label('Желаемый вес',exact=True).fill('72')
    shot(p,'novice','goal')
    # reload after partial, real owner-scoped draft
    p.reload();p.get_by_role('button',name='Снизить вес',exact=True).wait_for(timeout=20000)
    assert p.get_by_label('Желаемый вес',exact=True).input_value()=='72'
    p.get_by_role('button',name='Продолжить',exact=True).click();p.get_by_role('button',name=re.compile('Лёгкая')).click()
    p.get_by_role('button',name='Продолжить',exact=True).click();p.get_by_role('button',name='Начинаю',exact=True).click();p.get_by_role('button',name='Дома',exact=True).click()
    p.get_by_text('Инвентарь и время',exact=False).click()
    p.get_by_role('group',name='Доступный инвентарь').get_by_role('button',name='Собственный вес',exact=True).click()
    p.get_by_role('group',name='Тренировок в неделю').get_by_role('button',name='3',exact=True).click()
    p.get_by_role('group',name='Длительность').get_by_role('button',name='30',exact=True).click()
    p.get_by_role('button',name='Продолжить',exact=True).click();p.get_by_role('button',name='Сохранить и начать',exact=True).click()
    p.get_by_role('button',name='Перейти к питанию',exact=True).wait_for(timeout=20000)
    shot(p,'novice','results');p.get_by_role('button',name='Перейти к питанию',exact=True).click()
    p.locator('main[data-screen=food]').wait_for()
    saved=req('/api/profile',d);assert saved['goal']=='weight_loss' and saved['target_weight_kg']==72 and saved['equipment']==['bodyweight']
    return {'goal':saved['goal'],'targets':saved['targets'],'equipment':saved['equipment']}
def food_log(p,d):
    nav(p,'Питание')
    p.get_by_role('button',name='Добавить продукт: Завтрак',exact=True).click()
    p.get_by_role('textbox',name='Поиск продукта').fill('гречка')
    p.get_by_role('button',name=re.compile('^Добавить .*греч',re.I)).first.wait_for(timeout=15000)
    p.get_by_role('button',name=re.compile('^Добавить .*греч',re.I)).first.click()
    p.wait_for_timeout(500)
    p.keyboard.press('Escape')
    p.wait_for_timeout(250)
    day=req('/api/food-logs',d)
    assert day['items'],day
    shot(p,'novice','logged-food')
    return {'items':len(day['items']),'kcal':day['totals']['kcal']}
def weight_delayed(p,d):
    nav(p,'Главная')
    water=req('/api/water',d)['ml']
    p.get_by_role('button',name='Добавить воды, 250 мл',exact=True).click()
    p.wait_for_timeout(350);assert req('/api/water',d)['ml']==water+250
    p.reload();p.get_by_role('button',name='Добавить воды, 250 мл',exact=True).wait_for(timeout=20000)
    assert req('/api/water',d)['ml']==water+250
    return {'water_after':water+250}
def energy_invalid_target(p,d):
    nav(p,'Профиль');p.get_by_role('button',name='Мои данные',exact=True).click()
    field=p.get_by_role('textbox',name='Цель по весу, кг')
    field.wait_for()
    current=req('/api/profile',d)['target_weight_kg'];assert current is not None
    field.fill('301');p.get_by_role('heading',name='Мои данные',exact=False).first.click()
    p.wait_for_timeout(700)
    observed=req('/api/profile',d)['target_weight_kg']
    assert observed==current,f'Invalid 301 kg deleted/changed goal {current} -> {observed}'
    shot(p,'P1','invalid-weight-goal-after')
    return {'saved_goal':observed}
def weight_record(p,d):
    nav(p,'Главная')
    p.get_by_role('button',name=re.compile('^Взвеситься|^Вес сегодня:')).click()
    p.get_by_role('textbox',name='Вес, кг').fill('77,8')
    p.locator('.quick-weight.open').get_by_role('button',name='Сохранить',exact=True).click()
    p.get_by_role('button',name=re.compile('Вес сегодня:')).wait_for(timeout=10000)
    assert req('/api/profile',d)['weight_kg']==77.8
    p.reload();p.get_by_role('button',name=re.compile('Вес сегодня:')).wait_for(timeout=20000)
    return {'persisted_weight':77.8}
def profile_back(p):
    nav(p,'Профиль');p.get_by_role('button',name=re.compile('^Настройки')).click()
    p.get_by_role('heading',name='Настройки',exact=True).wait_for()
    p.evaluate('window.__tgBack()');p.wait_for_timeout(250)
    assert p.get_by_role('button',name=re.compile('^Настройки')).count() and not p.get_by_role('heading',name='Настройки',exact=True).count(),'Telegram Back does not exit Settings'
    shot(p,'P1','settings-back-after')
    return {'telegram_back':'restores profile'}
def data_edit_cancel(p,d):
    nav(p,'Профиль');p.get_by_role('button',name='Мои данные',exact=True).click();p.get_by_role('button',name='Изменить анкету',exact=True).wait_for()
    current=req('/api/profile',d)
    p.get_by_role('button',name='Изменить анкету',exact=True).click();p.get_by_label('Вес',exact=True).fill(str(current['weight_kg']+10))
    p.get_by_role('button',name='Отмена',exact=True).click()
    p.get_by_role('button',name='Изменить анкету',exact=True).click()
    observed=p.get_by_label('Вес',exact=True).input_value()
    assert float(observed)==current['weight_kg'],f'Explicit cancel restored unsaved draft {observed} instead of saved {current["weight_kg"]}'
    shot(p,'P1','questionnaire-cancel-after')
    p.get_by_role('button',name='Отмена',exact=True).click()
    return {'saved_weight':current['weight_kg']}
def training_catalog(p,d,case):
    nav(p,'Тренировки');p.get_by_role('button',name='Программы',exact=True).click()
    p.get_by_role('searchbox',name='Поиск программ').fill('Домашняя' if case=='home' else 'Full Body')
    p.get_by_role('button',name='Посмотреть тренировки',exact=True).first.click()
    p.locator('.ready-program-page').wait_for()
    p.get_by_role('button',name=re.compile('Как заниматься и прогрессировать')).click()
    p.locator('.academy-overlay .faq-list').wait_for();p.get_by_role('button',name='Назад',exact=True).click()
    assert p.locator('.ready-program-page').is_visible();shot(p,case,'program-preview')
    p.get_by_role('button',name='Выбрать программу',exact=True).click()
    p.get_by_role('button',name=re.compile('Начать тренировку')).first.wait_for(timeout=10000)
    shot(p,case,'program-chosen')
    return req('/api/settings',d)['program_id']
def workout_session(p,d,case):
    nav(p,'Тренировки')
    p.get_by_role('button',name='Начать тренировку',exact=True).click()
    p.locator('.session-progress').wait_for(timeout=15000)
    target=p.get_by_role('button',name=re.compile('^Отметить подход 1:'))
    if not target.count():
        for i in range(1,p.get_by_role('tablist',name='Упражнения').get_by_role('tab').count()):
            p.get_by_role('tablist',name='Упражнения').get_by_role('tab').nth(i).click()
            if target.count():break
    target.first.wait_for()
    weight=p.get_by_role('textbox',name='Вес следующего подхода, кг')
    if weight.count():
        weight.fill('42,5')
    shot(p,case,'session-before-save')
    target.first.click()
    p.wait_for_timeout(600)
    logs=req('/api/workout-logs',d)
    assert logs and any(w['sets']>=1 for w in logs),logs
    recorded=next(w for w in logs if w['sets']>=1)
    p.get_by_role('button',name='Меню тренировки',exact=True).click() if p.get_by_role('button',name='Меню тренировки',exact=True).count() else p.locator('summary[aria-label="Меню тренировки"]').click()
    p.get_by_role('button',name='Свернуть',exact=True).click()
    p.get_by_role('button',name=re.compile('Вернуться к тренировке')).wait_for()
    p.get_by_role('button',name=re.compile('Вернуться к тренировке')).click()
    p.locator('.session-progress').wait_for()
    assert any(w['id']==recorded['id'] and w['sets']>=1 for w in req('/api/workout-logs',d))
    shot(p,case,'session-resumed')
    return {'log_id':recorded['id'],'sets':recorded['sets']}
def health_route(p,d):
    nav(p,'Профиль');p.get_by_role('button',name='Мои данные',exact=True).click()
    p.get_by_role('button',name=re.compile('Моё здоровье')).click();p.get_by_role('heading',name='Моё здоровье',exact=True).wait_for()
    shot(p,'health','health')
    before=req('/api/health-diary',d)
    # Consent or diary content isn't changed by opening the view.
    p.evaluate('window.__tgBack()');p.get_by_role('button',name=re.compile('Моё здоровье')).wait_for()
    after=req('/api/health-diary',d);assert after==before
    return {'consent':after['consent'],'labs':len(after['labs']),'supplements':len(after['supplements'])}
def health_lab(p,d):
    nav(p,'Профиль');p.get_by_role('button',name='Мои данные',exact=True).click();p.get_by_role('button',name=re.compile('Моё здоровье')).click()
    p.get_by_text('Внесу только вымышленные данные.',exact=True).click();p.get_by_role('button',name='Открыть демо',exact=True).click()
    p.get_by_role('button',name='Добавить анализ',exact=True).click()
    p.get_by_label('Название показателя').fill('Показатель QA');p.get_by_label('Результат').fill('12,3');p.get_by_label('Единица измерения').fill('ед.')
    p.get_by_role('button',name='Сохранить',exact=True).click();p.get_by_text('Показатель QA',exact=True).first.wait_for()
    assert any(x['marker']=='Показатель QA' and x['value']==12.3 for x in req('/api/health-diary',d)['labs'])
    p.reload();p.get_by_role('navigation',name='Основная навигация').wait_for(timeout=20000)
    nav(p,'Профиль');p.get_by_role('button',name='Мои данные',exact=True).click();p.get_by_role('button',name=re.compile('Моё здоровье')).click()
    p.get_by_text('Показатель QA',exact=True).first.wait_for();shot(p,'health','persisted-lab')
    p.get_by_role('button',name='Мои данные',exact=True).click()
    return {'synthetic_lab_persisted':True}
def deep_month_profile(p,d):
    boot(p,d,'month')
    p.locator('main[data-screen=progress]').wait_for()
    p.get_by_text('Рейтинг месяца',exact=True).wait_for()
    shot(p,'returning','month-deeplink-start')
    nav(p,'Профиль');p.get_by_role('button',name='Мои данные',exact=True).click()
    p.get_by_role('button',name='Изменить анкету',exact=True).wait_for(timeout=5000)
    assert p.get_by_role('heading',name='Мои данные',exact=False).count()
    shot(p,'P1','month-deeplink-mydata-after')
    return 'deep-link month does not hijack profile MyData'
def academy_profile(p,d):
    nav(p,'Профиль');p.get_by_role('button',name=re.compile('^Академия NEX')).click();p.locator('.guide-catalog-list').wait_for()
    p.get_by_role('button',name=re.compile('^Частые вопросы')).click();p.locator('.faq-topics').wait_for()
    p.evaluate('window.__tgBack()');p.locator('.guide-catalog-list').wait_for()
    p.evaluate('window.__tgBack()');p.get_by_role('button',name=re.compile('^Академия NEX')).wait_for()
    return 'FAQ + Academy Telegram back stack'
def signed_auth(uid,token):
    user={'id':uid,'first_name':'Synthetic','language_code':'ru'}
    fields={'auth_date':str(int(time.time())),'user':json.dumps(user,separators=(',',':'))}
    fields['hash']=hmac.new(hmac.new(b'WebAppData',token.encode(),hashlib.sha256).digest(),'\n'.join(f'{k}={v}' for k,v in sorted(fields.items())).encode(),hashlib.sha256).hexdigest()
    return urlencode(fields)
def free_pro(p,base,active):
    p.goto(base+'/',wait_until='domcontentloaded');p.get_by_role('navigation',name='Основная навигация').wait_for(timeout=20000)
    if active:
        nav(p,'Профиль');p.get_by_role('button',name=re.compile('^Настройки')).click()
        p.get_by_role('button',name='Управление подпиской',exact=True).click()
    else:
        nav(p,'Питание');p.get_by_role('button',name=re.compile('Подбор рациона PRO')).click()
    shot(p,'pro' if active else 'free','subscription')
    if active:p.get_by_text('Доступ активен',exact=True).wait_for()
    else:assert not p.get_by_text('Доступ активен',exact=True).count()
    if active:
        p.get_by_role('button',name=re.compile('Назад в настройки')).click()
        p.get_by_role('heading',name='Настройки',exact=True).wait_for()
    else:
        p.get_by_role('button',name=re.compile('Назад к питанию')).click()
        p.get_by_role('button',name=re.compile('Подбор рациона PRO')).wait_for()
    return {'pro':active}
if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
        # 1: fresh novice, actual questionnaire/draft/persistence
        c,p=context(b,320,'dark');d=START
        if check_step(p,'novice','onboarding',lambda:onboarding(p,d)):
            check_step(p,'novice','tabs',lambda:all_tabs(p,'novice'))
            check_step(p,'novice','food-log',lambda:food_log(p,d))
            check_step(p,'novice','water-persistence',lambda:weight_delayed(p,d))
            check_step(p,'novice','weight-record',lambda:weight_record(p,d))
            check_step(p,'novice','profile-cancel',lambda:data_edit_cancel(p,d))
        c.close()
        # 2: advanced training user 390 dark, mouse; 3: home equipment 430 light/touch
        for n,case,prof,width,theme,touch in [(1,'advanced',ADVANCED,390,'dark',False),(2,'home',HOME,430,'light',True)]:
            dev=START+n;seed(dev,prof,theme=theme);c,p=context(b,width,theme,touch);boot(p,dev)
            check_step(p,case,'tabs',lambda:all_tabs(p,case))
            if check_step(p,case,'program-route',lambda:training_catalog(p,dev,case)):
                check_step(p,case,'workout-save-minimize',lambda:workout_session(p,dev,case))
            c.close()
        # 4: health/consent, separate user with no actual medical values
        d=START+3;seed(d,HEALTH,True,'light');c,p=context(b,390,'light');boot(p,d)
        check_step(p,'health','tabs',lambda:all_tabs(p,'health'))
        check_step(p,'health','health-route',lambda:health_route(p,d));check_step(p,'health','synthetic-lab',lambda:health_lab(p,d));c.close()
        # 5: returning synthetic owner with seeded real journal history from previous session
        d=START+4;seed(d,HOME,False,'dark');req('/api/water',d,'POST',{'delta_ml':250});c,p=context(b,430,'dark',False);boot(p,d)
        check_step(p,'returning','tabs',lambda:all_tabs(p,'returning'))
        check_step(p,'returning','academy-faq-back',lambda:academy_profile(p,d))
        check_step(p,'returning','energy-invalid-target',lambda:energy_invalid_target(p,d))
        check_step(p,'returning','questionnaire-cancel',lambda:data_edit_cancel(p,d))
        check_step(p,'returning','profile-settings-back',lambda:profile_back(p))
        check_step(p,'returning','month-deeplink-mydata',lambda:deep_month_profile(p,d))
        c.close()
        # 6: actual signed FREE and PRO accounts with dummy local-only token.
        token=os.getenv('UX_DUMMY_TOKEN')
        if token:
            for uid,active in [(80001001,False),(80001002,True)]:
                auth=signed_auth(uid,token)
                for path,method,payload in [('/api/auth','POST',None),('/api/consent','POST',{'health':False}),('/api/profile','PUT',BASE_PROFILE)]:
                    req(path,method=method,data=payload,base=FREE,auth=auth)
                if active:
                    assert os.environ.get('UX_FREE_DB')=='ux_audit_free'
                    subprocess.run([os.environ['UX_PYTHON'],str(Path(__file__).with_name('fixture-db.py')),'pro'],check=True,capture_output=True)
                actual=req('/api/subscription',base=FREE,auth=auth);assert actual['active']==active,actual
                c,p=context(b,390,'dark',False,auth);check_step(p,'pro' if active else 'free','subscription',lambda:free_pro(p,FREE,active));c.close()
        b.close()
    (OUT/'results.json').write_text(json.dumps({'results':RESULTS,'issues':ISSUES},ensure_ascii=False,indent=2,default=str))
    print(json.dumps({'pass':sum(r['status']=='PASS' for r in RESULTS),'fail':sum(r['status']=='FAIL' for r in RESULTS),'issues':ISSUES},ensure_ascii=False),flush=True)
