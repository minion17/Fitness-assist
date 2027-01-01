"""Actual built UI connected to a local synthetic DEV_AUTH-only test backend."""
import json, os, re, urllib.request, urllib.error
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
BASE=os.environ.get('NEXTLY_CONSTRUCTOR_URL','http://127.0.0.1:55373')
assert urlparse(BASE).hostname in ('127.0.0.1','localhost')
OUT=Path(os.environ.get('NEXTLY_CONSTRUCTOR_QA','/tmp/nextly-constructor-browser'));OUT.mkdir(exist_ok=True)
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def request(uid,method,path,body=None):
 r=urllib.request.Request(BASE+path,method=method,headers={'Authorization':f'tma dev=-{uid}','X-Timezone':'Asia/Yekaterinburg','Content-Type':'application/json'},data=json.dumps(body).encode() if body is not None else None)
 with opener.open(r,timeout=25) as x:
  payload=x.read()
  return json.loads(payload) if payload else None
def seed(uid,theme):
 a=request(uid,'POST','/api/auth',{})
 assert a['telegram_id']==-uid,a
 request(uid,'POST','/api/consent',{'health':True})
 request(uid,'PUT','/api/profile',{'sex':'male','birth_year':1994,'height_cm':180,'weight_kg':80,'activity':'moderate','goal':'muscle_gain','experience':'beginner','equipment':['bodyweight','dumbbells','barbell','bench','pullup_bar','cable_machine'],'sessions_per_week':3,'session_minutes':45,'place':'gym_s'})
 ex=next(e for e in request(uid,'GET','/api/exercises') if e['name']=='Жим штанги лежа')
 prog=request(uid,'POST','/api/programs',{'name':'Тестовый план','days':[{'name':'Грудь','exercises':[{'exercise_id':ex['id'],'sets':3,'reps':'8','rest_seconds':60}]}]})
 request(uid,'PUT','/api/settings',{'program_id':prog['id'],'theme':theme,'accent':'#fb955f'})
 return prog
def click(p,name):
 p.get_by_role('button',name=name,exact=True).click(timeout=15000)
def measure(p,name,case,results,shot=False):
 vals=p.evaluate("""()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth,
 fields:[...document.querySelectorAll('.planner-search input,.routine-gear-check input')].filter(e=>e.getClientRects().length).map(e=>({label:e.getAttribute('aria-label'),width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height,font:parseFloat(getComputedStyle(e).fontSize)}))})""")
 assert vals['scroll']<=vals['viewport']+1,(case,name,vals)
 for f in vals['fields']:
  if not f['label'].startswith('У меня есть'):
   assert f['height']>=44 and f['font']>=16 and f['width']>=120,(case,name,f)
 results.append({'case':case,'stage':name,**vals})
 if shot:p.screenshot(path=str(OUT/f'{case}-{name}.png'))
def main():
 results=[]
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'])
  for i,(theme,width) in enumerate([(t,w) for t in ('dark','light') for w in (320,390,430,1024)]):
   uid=int(os.environ.get('NEXTLY_CONSTRUCTOR_DEV_START','850'))+i
   prog=seed(uid,theme)
   case=f'{theme}-{width}'
   ctx=browser.new_context(viewport={'width':width,'height':844},has_touch=width<500,is_mobile=width<500,timezone_id='Asia/Yekaterinburg',reduced_motion='reduce')
   ctx.route('**/telegram-web-app.js',lambda r:r.abort())
   ctx.route('https://telegram.org/**',lambda r:r.abort())
   # Explicitly simulate unavailable remote (not bundled) exercise-media proxy.
   ctx.route('**/api/exercise-image/**',lambda r:r.abort())
   ctx.add_init_script("""window.Telegram={WebApp:{initData:'',initDataUnsafe:{},colorScheme:'dark',ready(){},expand(){},onEvent(){},offEvent(){},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},disableVerticalSwipes(){},enableClosingConfirmation(){},disableClosingConfirmation(){},BackButton:{show(){},hide(){},onClick(){},offClick(){}}}}""")
   p=ctx.new_page();p.set_default_timeout(10000);errors=[];bad=[]
   p.on('pageerror',lambda e:errors.append(str(e)))
   p.on('response',lambda r:bad.append([r.status,r.url]) if r.status>=500 and '/api/' in r.url else None)
   try:
    p.goto(BASE+f'/?dev={uid}',wait_until='domcontentloaded')
    p.get_by_role('navigation',name='Основная навигация').wait_for(timeout=25000)
    for _ in range(3):
     ok=p.get_by_role('button',name='Отлично',exact=True)
     if ok.count() and ok.first.is_visible():ok.first.click()
    p.get_by_role('navigation',name='Основная навигация').get_by_role('button',name='Тренировки',exact=True).click()
    click(p,'Меню тренера');click(p,'Собрать тренировку')
    p.locator('.lib-chips').get_by_role('button',name='Трицепс',exact=True,pressed=False).click()
    p.get_by_role('button',name=re.compile('Подобрать упражнения')).click()
    p.locator('.workout-planner').wait_for()
    p.get_by_role('button',name=re.compile('Добавить упражнение')).click()
    search=p.get_by_role('textbox',name='Поиск: Трицепс')
    search.fill('разгибание');search.scroll_into_view_if_needed()
    assert search.evaluate('e=>document.activeElement===e')
    measure(p,'catalog-search',case,results,True)
    p.get_by_role('button',name=re.compile('Заменить:')).first.click()
    dialog=p.get_by_role('dialog',name=re.compile('Заменить:'))
    dialog.wait_for()
    dialog.get_by_role('button',name='Полный список группы').click()
    chosen=dialog.locator('.planner-swap-option').first
    chosen.wait_for()
    dlg_search=dialog.get_by_role('textbox',name='Поиск замены')
    dlg_search.fill('разгибание')
    dlg_search.scroll_into_view_if_needed()
    assert dlg_search.evaluate('e=>document.activeElement===e')
    measure(p,'replacement',case,results,True)
    dialog.get_by_role('button',name='Закрыть').click()
    click(p,'Назад');click(p,'Назад') # planner -> muscle selector -> coach
    click(p,'Готовность мышц')
    sec=p.get_by_role('region',name='Рекомендации по восстановлению');sec.scroll_into_view_if_needed()
    min_sz=sec.locator('article p').first.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)')
    assert min_sz>=15,min_sz
    measure(p,'recovery',case,results,True)
    click(p,'Назад к тренеру');click(p,'Кардио и восстановление');click(p,'Мобильность')
    p.get_by_role('button',name=re.compile('Мобильность · всё тело')).wait_for()
    p.get_by_role('button',name=re.compile('Растяжка · фитбол')).wait_for()
    p.get_by_role('button',name=re.compile('Самомассаж · ролик')).scroll_into_view_if_needed()
    measure(p,'routines',case,results,True)
    p.get_by_role('button',name=re.compile('Самомассаж · ролик')).click()
    start=p.get_by_role('button',name='Начать',exact=True)
    assert start.is_disabled()
    cb=p.get_by_role('checkbox',name='У меня есть Ролик')
    cb.check()
    assert start.is_enabled()
    cb.scroll_into_view_if_needed()
    measure(p,'roller',case,results,True)
    if i==0:
     start.click();p.wait_for_timeout(2200);click(p,'Пауза')
     p.get_by_role('button',name=re.compile('Завершить и записать 0:0[12]')).click()
     p.get_by_text('Запись сохранена',exact=True).wait_for()
     rows=request(uid,'GET','/api/activity-sessions')['items'];assert rows[0]['activity_id']=='foam_roller' and 1<=rows[0]['duration_seconds']<=2,rows
    else:click(p,'Закрыть')
    click(p,'Назад');click(p,'Другие программы')
    card=p.locator('.catalog-program-card').filter(has_text='Тестовый план')
    card.get_by_role('button',name='Изменить').click()
    click(p,'Удалить программу')
    dialog=p.get_by_role('dialog',name='Убрать программу в архив?')
    assert dialog.get_by_text(re.compile('История тренировок останется')).is_visible()
    measure(p,'archive-confirm',case,results,True)
    dialog.get_by_role('button',name='Отмена',exact=True).click()
    assert prog['id'] in [v['id'] for v in request(uid,'GET','/api/programs')]
    click(p,'Удалить программу')
    p.get_by_role('button',name='Переместить в архив').click()
    p.get_by_role('button',name=re.compile('Архив программ')).wait_for()
    assert request(uid,'GET','/api/settings')['program_id'] is None
    assert prog['id'] not in [v['id'] for v in request(uid,'GET','/api/programs')]
    p.get_by_role('button',name=re.compile('Архив программ')).click()
    p.get_by_role('button',name='Вернуть: Тестовый план').wait_for()
    measure(p,'archive-list',case,results,True)
    p.get_by_role('button',name='Вернуть: Тестовый план').click()
    p.get_by_text('Программа возвращена в «Мои программы».').wait_for()
    actual=next(v for v in request(uid,'GET','/api/programs') if v['id']==prog['id'])
    assert actual['days'][0]['id']==prog['days'][0]['id']
    assert request(uid,'GET','/api/settings')['program_id'] is None
    assert not errors and not bad,(errors,bad)
    print('PASS',case,'catalog/replacement/recovery/routines/archive',flush=True)
   except Exception:
    print('FAIL',case,p.locator('body').inner_text()[:2500],errors,bad,flush=True)
    p.screenshot(path=str(OUT/f'{case}-FAIL.png'))
    raise
   finally:ctx.close()
  browser.close()
 (OUT/'results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
