#!/usr/bin/env python3
"""Actual NEXTLY Chromium walkthrough against fresh loopback DEV_AUTH database, no network/real users."""
import json,os,re,sys,time,urllib.request
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from datetime import datetime
BASE=os.environ.get('WORKOUT_QA_URL','http://127.0.0.1:5187');assert urlparse(BASE).hostname=='127.0.0.1'
OUT=Path(os.environ.get('WORKOUT_QA_OUT','/tmp/workout-browser-qa'));OUT.mkdir(parents=True,exist_ok=True)
TZ='Asia/Yekaterinburg'
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def req(dev,path,method='GET',data=None):
    r=urllib.request.Request(BASE+path,method=method,headers={'Authorization':f'tma dev={-dev}','X-Timezone':TZ,'Content-Type':'application/json'},data=json.dumps(data).encode() if data is not None else None)
    try:
        with opener.open(r,timeout=20) as res:
            text=res.read();return json.loads(text) if text else None
    except urllib.error.HTTPError as e:
        raise AssertionError((e.code,path,e.read().decode()[:600]))
PROFILE={'sex':'male','birth_year':1997,'height_cm':185,'weight_kg':90,'activity':'high','goal':'muscle_gain','experience':'advanced','place':'gym','equipment':['barbell','bench','dumbbells','pullup_bar','cable_machine'],'sessions_per_week':4,'session_minutes':60}
def seed(dev,theme):
    pre=req(dev,'/api/bootstrap','POST',{});version=pre['auth']['settings']['documents_version']
    req(dev,'/api/consent','POST',{'health':False,'ai':False,'documents_version':version,'terms':True,'main':True})
    req(dev,'/api/profile','PUT',PROFILE)
    req(dev,'/api/settings','PUT',{'theme':theme,'accent':'#ff8a5b'})
    plan=req(dev,'/api/programs/generate/preview','POST',{'goal':'gain_muscle','priority':'bench','equipment':['Штанга','Стойки','Скамья','Гантели'],'cycle_weeks':4,'session_minutes':60})
    saved=req(dev,'/api/programs','POST',{'name':'QA Жим','adaptive':True,'cycle_weeks':4,'schedule':plan['schedule'],'training_request':plan['training_request'],'days':plan['days'],'activate':True})
    req(dev,'/api/settings','PUT',{'program_id':saved['id']})
    return saved
MOCK="""let back=null;window.Telegram={WebApp:{initData:'',initDataUnsafe:{},colorScheme:'dark',ready(){},expand(){},onEvent(){},offEvent(){},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},disableVerticalSwipes(){},enableClosingConfirmation(){},disableClosingConfirmation(){},BackButton:{show(){},hide(){},onClick(cb){back=cb},offClick(cb){if(back===cb)back=null}}}};window.__tgBack=()=>{if(back)back()};"""
def dismiss(p):
    for i in range(4):
        x=p.get_by_role('button',name='Отлично',exact=True)
        if x.count() and x.first.is_visible():x.first.click();p.wait_for_timeout(100)
        else:break
def width(p):
    n=p.evaluate('Math.max(0,document.documentElement.scrollWidth-innerWidth)');assert n<=1,n;return n
def screenshot(p,key):p.screenshot(path=str(OUT/(key+'.png')),full_page=True)
checks=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'],headless=True)
    for i,(w,theme) in enumerate([(320,'dark'),(390,'dark'),(430,'dark'),(320,'light'),(390,'light'),(430,'light')]):
        dev=int(os.environ.get('WORKOUT_QA_START','910'))+i; key=f'{w}-{theme}'; plan=seed(dev,theme); print('seed',key,plan['days'][0]['day_name'],flush=True)
        ctx=browser.new_context(viewport={'width':w,'height':840},device_scale_factor=1,has_touch=True,is_mobile=True,timezone_id=TZ,color_scheme=theme,reduced_motion='reduce')
        ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE+'/') and not r.request.url.endswith('/telegram-web-app.js') and not re.search(r'/api/exercises/\d+/image',r.request.url) else r.abort())
        ctx.add_init_script(MOCK);p=ctx.new_page();p.set_default_timeout(12000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        try:
            p.goto(BASE+f'/?dev={dev}',wait_until='domcontentloaded');p.get_by_role('navigation',name='Основная навигация').wait_for(timeout=40000);dismiss(p)
            p.get_by_role('navigation',name='Основная навигация').get_by_role('button',name='Тренировки',exact=True).click();dismiss(p)
            p.get_by_role('button',name=re.compile('О тренировке:')).click();page=p.get_by_role('region',name='О тренировке');page.wait_for();width(p);assert page.get_by_role('img',name=re.compile('Мышцы:')).count()==1;assert not p.get_by_role('dialog').count();screenshot(p,key+'-plan')
            start_button=page.get_by_role('button',name='Начать тренировку');assert start_button.evaluate('(e)=>getComputedStyle(e).color!==getComputedStyle(e).backgroundColor');page.get_by_role('button',name='Назад к тренировкам').click();p.get_by_role('button',name=re.compile('О тренировке:')).wait_for();p.get_by_role('button',name='Начать тренировку').click();p.get_by_role('button',name='Все упражнения').click()
            cards=p.locator('.session-exercise');card=cards.first;card.wait_for();
            # Fill actual load for first saved working set; no fabricated additional sets.
            weights=card.locator('input[aria-label$=", вес"]');
            if weights.count():weights.first.fill('41')
            card.get_by_role('button',name='Сохранить подход 1').click();p.wait_for_function("document.querySelector('.session-exercise .check[aria-pressed=true]')")
            timer=card.locator('.session-rest-time strong');
            if timer.count():
                assert re.fullmatch(r'\d+:\d{2}',timer.inner_text()); geo=timer.evaluate('(e)=>{const a=e.getBoundingClientRect(),b=e.parentElement.getBoundingClientRect();return {contains:a.left>=b.left-1&&a.right<=b.right+1,text:e.innerText}}');assert geo['contains'],geo
            # Save the second actual set; last-set and previous-set ratings are independent.
            card.get_by_role('button',name='Сохранить подход 2').click();p.wait_for_function("document.querySelectorAll('.session-exercise .check[aria-pressed=true]').length===2")
            recorded=2
            if i==2: # exercise-list full completion must wait for the user's explicit finish tap
                for c in cards.all()[1:]:
                    for field in c.locator('input[aria-label$=", вес"]').all():field.fill('40')
                    for button in c.get_by_role('button',name=re.compile('Сохранить подход')).all():
                        button.click();recorded+=1
                        p.wait_for_function("n=>document.querySelectorAll('.session-exercise .check[aria-pressed=true]').length===n",arg=recorded)
                assert not p.get_by_role('article',name='Постер тренировки').count()
            width(p); screenshot(p,key+'-active')
            action=p.get_by_role('region',name='Завершение тренировки').get_by_role('button',name='Завершить тренировку');action.click();confirm=p.get_by_role('dialog',name='Завершить тренировку?')
            if i!=2:
                confirm.wait_for();confirm.get_by_role('button',name='Продолжить тренировку').click();assert len(req(dev,'/api/workout-logs'))==1 and req(dev,'/api/workout-logs')[0]['completed_at'] is None
                action.click();confirm.get_by_role('button',name='Завершить',exact=True).click()
            poster=p.get_by_role('article',name='Постер тренировки');poster.wait_for();width(p);assert poster.get_by_text(re.compile(f'Выполнено {recorded} из')).count()==1
            rating=p.locator('.exercise-effort-rating').first;rating.wait_for();buttons=rating.get_by_role('button');assert buttons.count()==3
            measurements=rating.evaluate("""e=>{let row=e.querySelector('.effort-row'),rr=row.getBoundingClientRect(),er=e.getBoundingClientRect();return {width:rr.width/er.width,buttons:[...row.querySelectorAll('button')].map(b=>{let r=document.createRange();r.selectNodeContents(b);let rects=[...r.getClientRects()];return {text:b.textContent,w:b.clientWidth,h:b.clientHeight,lines:rects.length,nowrap:getComputedStyle(b).whiteSpace,scroll:b.scrollWidth}})}}""")
            assert measurements['width']>.98,measurements
            assert all(x['h']>=44 and x['lines']<=1 and x['w']>=x['scroll']-1 for x in measurements['buttons']),measurements
            rating.get_by_role('button',name='Нормально').click();p.wait_for_function("document.querySelector('.exercise-effort-rating button[aria-pressed=true]')?.textContent==='Нормально'")
            prev=p.get_by_text('Уточнить предыдущие подходы',exact=True).first;prev.click();previous=p.locator('.exercise-effort-item').first.locator('details .exercise-effort-rating');previous.get_by_role('button',name='Легко').click();p.wait_for_function("document.querySelector('.exercise-effort-item details button[aria-pressed=true]')?.textContent==='Легко'");prev.click()
            overall=p.get_by_role('group',name='Оцени тренировку');overall.get_by_role('button',name='Нормально').click();
            screenshot(p,key+'-result');p.get_by_role('button',name='Готово',exact=True).click();dismiss(p)
            history=req(dev,'/api/workout-logs');assert len(history)==1 and history[0]['sets']==recorded and history[0]['completed_at'];record=history[0];duration=(datetime.fromisoformat(record['completed_at'])-datetime.fromisoformat(record['started_at'])).total_seconds();assert duration>=0
            assert len(req(dev,f"/api/workout-logs/{record['id']}")['sets'])==recorded
            p.get_by_role('button',name='Меню тренера').click();p.get_by_role('button',name='История тренировок').click();hist=p.get_by_role('region',name='История тренировок');hist.wait_for();width(p);screenshot(p,key+'-history')
            hist.locator('.workout-journal-log').first.click();detail=p.get_by_role('region',name='Выполненная тренировка');detail.wait_for();detail.get_by_role('heading',name=re.compile('Записанные упражнения')).wait_for();width(p);assert detail.get_by_role('img',name=re.compile('Мышцы:')).count()==1;assert not p.get_by_role('dialog').count();screenshot(p,key+'-detail')
            detail.get_by_role('button',name='Назад к истории').click();hist.wait_for()
            if i==5:
                hist.get_by_role('button',name=re.compile('Записать прошедшую')).click();p.get_by_label('Начало',exact=True).wait_for();assert not p.get_by_label('Начало',exact=True).input_value() and not p.get_by_label('Минут',exact=True).input_value();p.get_by_role('radio',name='Вчера').click();p.get_by_label('Начало',exact=True).fill('12:00');p.get_by_label('Минут',exact=True).fill('45')
                for field in p.locator('.past-workout input[aria-label$=": вес"]').all():field.fill('40')
                p.get_by_role('button',name=re.compile('Сохранить ·')).click();p.get_by_role('article',name='Постер тренировки').wait_for();assert p.get_by_text('мин (вручную)',exact=True).count()>0;screenshot(p,key+'-manual');p.get_by_role('button',name='Готово',exact=True).click();hist.wait_for();manual=next(l for l in req(dev,'/api/workout-logs') if l['after']);assert (datetime.fromisoformat(manual['completed_at'])-datetime.fromisoformat(manual['started_at'])).total_seconds()==2700
            p.evaluate('window.__tgBack()');p.get_by_role('heading',name='Твой тренер').wait_for()
            assert not errors,errors
            result={'width':w,'theme':theme,'rating':measurements,'duration_seconds':duration,'completed_sets':recorded,'page_errors':len(errors)};checks.append(result);print('PASS',key,json.dumps(result,ensure_ascii=False),flush=True)
        except Exception as e:
            screenshot(p,key+'-FAIL');print('FAILED',key,str(e),p.locator('body').inner_text()[:2500],flush=True);raise
        finally:ctx.close()
    browser.close()
(OUT/'browser-metrics.json').write_text(json.dumps(checks,indent=2,ensure_ascii=False));print('PASS',len(checks),'browser cases')
