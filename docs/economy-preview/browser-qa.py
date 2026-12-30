from pathlib import Path
import os
from playwright.sync_api import sync_playwright
import urllib.request,json
class Response:
 def __init__(self,r):self.ok=True;self.text=r.read().decode()
 def json(self):return json.loads(self.text)
class Requests:
 def put(self,url,headers,json):return Response(urllib.request.urlopen(urllib.request.Request(url,method='PUT',headers={**headers,'Content-Type':'application/json'},data=__import__('json').dumps(json).encode())))
 def get(self,url,headers):return Response(urllib.request.urlopen(urllib.request.Request(url,headers=headers)))
requests=Requests()
url=os.environ.get('PREVIEW_URL','http://127.0.0.1:5189')
h={'Authorization':'tma dev=-987','X-Timezone':'UTC'}
profile={'sex':'male','birth_year':1998,'height_cm':182,'weight_kg':78.4,'activity':'moderate','goal':'weight_loss'}
r=requests.put(url+'/api/profile',headers=h,json=profile);assert r.ok,r.text
with urllib.request.urlopen(urllib.request.Request(url+'/api/consent',method='POST',headers={**h,'Content-Type':'application/json'},data=b'{"health":false}')) as res: assert res.status==200
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=1,has_touch=True,is_mobile=True,timezone_id='UTC')
 p=ctx.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
 p.route('https://telegram.org/**',lambda route:route.abort())
 p.goto(url+'/?dev=987')
 p.locator('.economy-compact').wait_for(timeout=20000)
 assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
 p.wait_for_timeout(900); p.screenshot(path='../nextly-xp-home.png',full_page=True)
 print('PASS Home actual bootstrap + economy state')
 # actual Home water quick-add actions, not direct fixture mutation
 goal=requests.get(url+'/api/water',headers=h).json()['goal_ml']
 for _ in range((goal+249)//250):
    with p.expect_response(lambda r:r.url.endswith('/api/water') and r.request.method=='POST') as water_response:
        p.get_by_role('button',name='Добавить воды, 250 мл').click()
    assert water_response.value.ok
 p.locator('.economy-compact').filter(has_text='10/80 XP сегодня').wait_for()
 assert requests.get(url+'/api/economy',headers=h).json()['today_xp']==10
 print('PASS actual Home water taps -> SQL persisted 10 XP, UI refreshed')
 p.get_by_role('button',name='Открыть прогресс и оформление').click()
 p.locator('.economy-panel').wait_for()
 p.wait_for_timeout(900); p.screenshot(path='../nextly-xp-profile.png',full_page=True)
 assert p.locator('.economy-domains > div').count()==5
 print('PASS Profile five domains')
 p.get_by_role('button',name='Магазин оформления').click()
 p.get_by_role('heading',name='Твой стиль').wait_for()
 item=p.locator('.economy-item').filter(has_text='Северное сияние')
 item.get_by_role('button').click()
 item.get_by_role('button',name='Применить').wait_for()
 item.get_by_role('button').click()
 item.get_by_role('button',name='Выбрано').wait_for()
 p.wait_for_timeout(900); p.screenshot(path='../nextly-xp-shop.png',full_page=True)
 st=requests.get(url+'/api/economy',headers=h).json()
 assert st['active_nick']=='aurora_nick' and st['available']==80,st
 print('PASS Purchase 20 diamonds, equip actual API, remaining 80')
 p.get_by_role('button',name='Темы',exact=True).click()
 assert p.locator('.economy-item').count()==2
 item=p.locator('.economy-item').filter(has_text='Аметист')
 item.get_by_role('button').click()
 item.get_by_role('button',name='Применить').wait_for()
 item.get_by_role('button').click()
 item.get_by_role('button',name='Выбрано').wait_for()
 assert p.evaluate("document.documentElement.dataset.economyTheme==='violet_theme'")
 st=requests.get(url+'/api/economy',headers=h).json()
 assert st['active_theme']=='violet_theme' and st['available']==40,st
 p.wait_for_timeout(900); p.screenshot(path='../nextly-xp-theme.png',full_page=True)
 print('PASS buy/equip theme and persisted balance 40')
 requests.put(url+'/api/settings',headers=h,json={'theme':'dark','accent':'#a98bff'})
 p.reload()
 p.locator('.economy-compact').wait_for()
 assert p.evaluate("document.documentElement.dataset.economyTheme==='violet_theme'")
 assert p.evaluate("document.documentElement.dataset.theme==='dark'")
 p.wait_for_timeout(900); p.screenshot(path='../nextly-xp-home-dark.png',full_page=True)
 p.get_by_role('button',name='Профиль',exact=True).click()
 print('PASS restart preserves nick/theme and dark render')
 p.get_by_role('button',name='Последовательность NEX').click()
 p.get_by_role('heading',name='NEX Sequence').wait_for()
 p.wait_for_timeout(900); p.screenshot(path='../nextly-xp-arcade.png',full_page=True)
 assert requests.get(url+'/api/economy',headers=h).json()['available']==40
 print('PASS Arcade actual integrated route, no money changes')
 assert not errs,errs
 print('PASS no JavaScript errors')
 b.close()
