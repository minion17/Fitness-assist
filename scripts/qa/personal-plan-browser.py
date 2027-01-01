import json, os, re, sys
from pathlib import Path
from urllib.request import Request, build_opener, ProxyHandler
from playwright.sync_api import sync_playwright
# Run only against an isolated, disposable, DEV_AUTH-enabled database.
from urllib.parse import urlparse
assert os.environ.get('NEXTLY_PLAN_SMOKE_SYNTHETIC') == '1', 'Confirm isolated synthetic DB'
BASE=os.environ.get('NEXTLY_PLAN_BASE','http://127.0.0.1:51887')
assert urlparse(BASE).hostname in ('127.0.0.1','localhost','::1'), 'Loopback only'
UID_START=int(os.environ.get('NEXTLY_PLAN_UID_START','820'))
OUT=Path(os.environ.get('NEXTLY_PLAN_OUT','/tmp/nextly-plan-browser'));OUT.mkdir(parents=True,exist_ok=True)
opener=build_opener(ProxyHandler({}))
results=[]; issues=[]

def req(path,uid,method='GET',body=None):
    with opener.open(Request(BASE+path,method=method,headers={'Authorization':f'tma dev={-uid}','Content-Type':'application/json','X-Timezone':'Asia/Yekaterinburg'},data=json.dumps(body).encode() if body is not None else None),timeout=30) as r:
        return json.load(r)

def click(p,name): p.get_by_role('button',name=name,exact=True).click()
def nav(p,name): p.get_by_role('navigation',name='Основная навигация').get_by_role('button',name=name,exact=True).click()
def seed(uid,theme):
    req('/api/auth',uid,'POST')
    req('/api/consent',uid,'POST',{'health':False})
    req('/api/profile',uid,'PUT',{'sex':'male','birth_year':1998,'height_cm':180,'weight_kg':90,'activity':'moderate','goal':'fat_loss','target_weight_kg':88,'body_now':4,'body_target':2,'experience':'intermediate','place':'gym','equipment':['barbell','bench','dumbbells'],'sessions_per_week':4,'session_minutes':45,'training_days':[0,2,4,6]})
    req('/api/settings',uid,'PUT',{'theme':theme,'accent':'#ff8a5b'})

def shot(p,case,step,selector=None):
    f=str(OUT/f'{case}-{step}.png')
    if selector:p.locator(selector).first.screenshot(path=f,animations='disabled')
    else:p.screenshot(path=f,animations='disabled')

def geometry(p,case,step):
    sizes=p.evaluate('''()=>({vw:innerWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth,local:[...document.querySelectorAll('.intent-meter-head,.intent-week-head,.intent-gear-option,.intent-plan-intro,.intent-result-metrics,.passport-metrics,.goal-weight-comparison')].filter(e=>e.offsetWidth&&e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth])})''')
    if max(sizes['scroll'],sizes['body'])>sizes['vw']+1 or sizes['local']:
        issues.append([case,step,'geometry',sizes])
    return sizes

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('NEXTLY_PLAN_CHROMIUM'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
    for i,(width,theme) in enumerate([(w,t) for w in [320,390,430,1024] for t in ['dark','light']]):
        uid=UID_START+i;case=f'{width}-{theme}';seed(uid,theme)
        context=browser.new_context(viewport={'width':width,'height':844},device_scale_factor=1,has_touch=width<500,is_mobile=width<500,timezone_id='Asia/Yekaterinburg',color_scheme=theme,reduced_motion='reduce')
        context.route('https://telegram.org/**',lambda r:r.abort())
        context.route('**/api/exercises/*/image**',lambda r:r.abort())
        p=context.new_page();p.set_default_timeout(12000)
        p.on('pageerror',lambda e:issues.append([case,'js',str(e)]))
        p.on('response',lambda r:issues.append([case,'http',r.status,r.url]) if '/api/' in r.url and r.status>=500 else None)
        try:
            p.goto(BASE+f'/?dev={uid}',wait_until='domcontentloaded')
            p.get_by_role('navigation',name='Основная навигация').wait_for(timeout=30000)
            b=p.get_by_role('button',name='Отлично',exact=True)
            if b.count() and b.first.is_visible():b.first.click()
            nav(p,'Профиль');click(p,'Мои данные');p.get_by_role('img',name='Сравнение текущего и целевого веса').wait_for()
            assert p.get_by_text('Иллюстрация цели, не прогноз изменений тела.').is_visible()
            assert p.get_by_role('img',name='Сравнение текущего и целевого веса').get_attribute('aria-description')=='Сейчас 90 кг, цель 88 кг'
            geometry(p,case,'body');shot(p,case,'body','.profile-overview')
            nav(p,'Тренировки');click(p,'Создать персональную программу')
            click(p,'Выбрать персональный путь');p.get_by_role('heading',name='Цель',exact=True).wait_for();click(p,'Далее')
            p.get_by_label('Силовой приоритет').select_option('bench')
            p.get_by_label('Жим лёжа: текущий вес, кг').fill('100');p.get_by_label('Жим лёжа: текущие повторы').fill('6')
            p.get_by_text('Другой спорт и текущая нагрузка',exact=True).click();p.get_by_label('Тяжёлый бег, раз в неделю').fill('1')
            p.get_by_text('Задать измеримую цель',exact=True).click();p.get_by_label('Целевой вес штанги, кг').fill('105');p.get_by_label('Сколько повторов в подходе').fill('6')
            geometry(p,case,'focus');shot(p,case,'focus','.intent-focus');click(p,'Далее')
            assert p.get_by_role('heading',name='Веса и оборудование').is_visible()
            assert not p.get_by_role('checkbox',name='Турник').count()
            for gear in ['Штанга','Стойки','Скамья','Гантели']:
                current=p.get_by_role('checkbox',name=gear,exact=True)
                if not current.is_checked():current.locator('..').click()
            geometry(p,case,'gear1');shot(p,case,'gear1','.intent-flow');click(p,'Далее')
            p.get_by_role('checkbox',name='Турник',exact=True).locator('..').click();click(p,'Назад')
            assert p.get_by_role('checkbox',name='Штанга',exact=True).is_checked();click(p,'Далее')
            assert p.get_by_role('checkbox',name='Турник',exact=True).is_checked();click(p,'Далее')
            p.get_by_role('radio',name='Много',exact=True).locator('..').click();assert not p.get_by_role('checkbox',name='Жим ногами').count();click(p,'Далее')
            p.get_by_role('checkbox',name='Жим ногами').locator('..').click();p.get_by_role('checkbox',name='Верхний блок').locator('..').click()
            geometry(p,case,'machines');shot(p,case,'machines','.intent-flow');click(p,'Далее')
            p.get_by_label('Минимальный шаг общего веса штанги').select_option('2.5');click(p,'Далее')
            p.get_by_role('radio',name='Свободный график').locator('..').click();p.get_by_role('radiogroup',name='Тренировок в неделю').get_by_role('radio',name='4',exact=True).locator('..').click()
            assert p.get_by_text('32 занятия до пересмотра',exact=True).is_visible()
            geometry(p,case,'free');shot(p,case,'free','.intent-flow')
            p.get_by_role('radio',name='Свои дни недели').locator('..').click();p.get_by_role('radio',name='4 повторения плана').locator('..').click()
            assert p.get_by_text('16 занятий до пересмотра',exact=True).is_visible()
            geometry(p,case,'weekly');shot(p,case,'weekly','.intent-flow')
            with p.expect_response(lambda r:r.url.endswith('/api/programs/generate/preview') and r.request.method=='POST') as response:click(p,'Показать план')
            r=response.value;payload=r.request.post_data_json;assert r.ok,(r.status,r.text());plan=r.json()
            assert payload['equipment']==['Штанга','Стойки','Скамья','Гантели','Гантель','Турник'],payload
            assert payload['machine_access']=={'level':'many','types':['leg_press','lat_pulldown']},payload
            assert payload['cycle_weeks']==4 and payload['schedule']['weekdays']==[0,2,4,6],payload
            p.get_by_role('heading',name='Твой план',exact=True).wait_for()
            assert p.get_by_role('group',name='Недельный график').is_visible()
            assert p.get_by_text('16',exact=True).is_visible();geometry(p,case,'preview');shot(p,case,'preview','.intent-plan-poster')
            click(p,'Готово');p.get_by_role('button',name='О программе',exact=True).wait_for(timeout=20000)
            program_id=req('/api/settings',uid)['program_id'];assert program_id
            click(p,'О программе');p.get_by_role('dialog',name='О программе').wait_for();p.get_by_role('group',name='Недельный график').wait_for()
            geometry(p,case,'passport');shot(p,case,'passport','.program-passport')
            results.append({'case':case,'program_id':program_id,'sessions':len(plan['days'])*plan['cycle_weeks'],'minutes':[d['estimated_minutes'] for d in plan['days']],'status':'PASS'})
            print('PASS',case,results[-1],flush=True)
        except Exception as e:
            results.append({'case':case,'status':'FAIL','error':str(e)[:700]});print('FAIL',case,str(e),flush=True);shot(p,case,'FAIL')
            # stop fast on any true failure for repair
            context.close();break
        context.close()
    browser.close()
(OUT/'result.json').write_text(json.dumps({'results':results,'issues':issues},ensure_ascii=False,indent=2))
print('RESULT',json.dumps({'results':results,'issues':issues},ensure_ascii=False),flush=True)
assert len(results)==8 and all(x['status']=='PASS' for x in results) and not issues
