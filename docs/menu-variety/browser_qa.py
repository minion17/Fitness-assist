"""Actual built UI + local API, synthetic negative dev accounts only."""
import json,re,subprocess,urllib.request,urllib.error,os
from pathlib import Path
from playwright.sync_api import sync_playwright

base='http://127.0.0.1:51997'
outdir=Path(os.environ.get('NEXTLY_VARIETY_QA_DIR','variety-browser'))
outdir.mkdir(exist_ok=True)
seed=json.loads(Path('variety-browser-seed.json').read_text())
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))

def request(uid,method,path,body=None):
 req=urllib.request.Request(base+path,data=None if body is None else json.dumps(body).encode(),headers={'Authorization':f'tma dev=-{uid}','Content-Type':'application/json','X-Timezone':'Asia/Yekaterinburg'},method=method)
 try:
  with opener.open(req,timeout=20) as res:return json.loads(res.read())
 except urllib.error.HTTPError as ex:raise RuntimeError(f'{method} {path}: {ex.code} {ex.read().decode()[:2000]}') from ex

def set_up(uid,theme):
 a=request(uid,'POST','/api/auth',{})
 assert a['telegram_id']==-uid,a
 request(uid,'POST','/api/consent',{'health':True})
 request(uid,'PUT','/api/profile',{'sex':'male','birth_year':1990,'height_cm':182,'weight_kg':78.4,'activity':'moderate','goal':'weight_loss'})
 request(uid,'PUT','/api/meal-preferences',{'days':7,'goal':'weight_loss','allergies':'молочное глютен','budget':4500,'cooking_mode':'varied','snack_policy':'selected_only','selected_meals':['breakfast','lunch','dinner']})
 subprocess.run(['psql','-X','-v','ON_ERROR_STOP=1','-U','varietyqa','-h','127.0.0.1','-p','55497','-d','nextly_variety_xp_preview','-c',f"UPDATE users SET pro_until=now()+interval '1 day' WHERE telegram_id={-uid};"],check=True,capture_output=True)
 request(uid,'PUT','/api/settings',{'theme':theme})
 saved=request(uid,'PUT','/api/meal-plan',seed)
 assert saved['plan']['days']==seed['plan']['days']
 today=request(uid,'GET','/api/meal-plan/today')
 assert today and isinstance(today.get('meals'),list),today

def ids(plan):return [m['id'] for d in plan['days'] for m in d['meals']]
results=[]
with sync_playwright() as pw:
 browser=pw.chromium.launch(headless=True,executable_path='/tmp/chromium',args=['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--disable-gpu'])
 for uid,theme,width,height in [(976,'dark',390,844),(975,'light',320,700)]:
  set_up(uid,theme)
  ctx=browser.new_context(viewport={'width':width,'height':height},timezone_id='Asia/Yekaterinburg')
  page=ctx.new_page()
  errors=[];bad=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('response',lambda r:bad.append([r.status,r.url]) if r.status>=500 and '/api/' in r.url else None)
  page.goto(base+f'/?dev={uid}',wait_until='domcontentloaded')
  page.get_by_role('button',name='Питание',exact=True).click(timeout=15000)
  try:
   page.get_by_role('button',name='Мой персональный рацион: Весь рацион · блюда и покупки',exact=True).click(timeout=20000)
   page.get_by_role('button',name='Составить следующий рацион').click(timeout=20000)
  except Exception:
   print('UI diagnostic:',page.locator('body').inner_text()[:2500],flush=True)
   page.screenshot(path=str(outdir/f'{theme}-{width}-diagnostic.png'))
   raise
  note=page.get_by_text(re.compile(r'Новые блюда: [1-9]\d* из \d+'))
  note.wait_for(timeout=20000)
  summary=note.text_content()
  note.scroll_into_view_if_needed()
  page.screenshot(path=str(outdir/f'{theme}-{width}-renewal.png'))
  overflow=page.evaluate('document.documentElement.scrollWidth > window.innerWidth')
  with page.expect_response(lambda r: '/api/meal-plan' in r.url and r.request.method=='PUT') as res:
   page.get_by_role('button',name='Сохранить и использовать рацион').click(timeout=15000)
  assert res.value.status==200,(res.value.status,res.value.text())
  saved=request(uid,'GET','/api/meal-plan')['plan']
  old=ids(seed['plan']);new=ids(saved);novel=len(set(new)-set(old))
  assert f'Новые блюда: {novel} из {len(set(new))}' in summary
  assert novel>0 and saved['basketCostRub']<=4500 and saved['quality']['energyDays']==0 and saved['quality']['macroDays']==0
  assert not errors and not bad and not overflow,(errors,bad,overflow)
  results.append({'theme':theme,'width':width,'saved_http':res.value.status,'new_recipes':novel,'distinct_recipes':len(set(new)),'meals':len(new),'prior_meals':sum(m in old for m in new),'budget':saved['budgetRub'],'basket_cost':saved['basketCostRub'],'energy_days':saved['quality']['energyDays'],'macro_days':saved['quality']['macroDays'],'summary':summary,'js_errors':errors,'api_5xx':bad,'overflow':overflow})
  ctx.close()
 browser.close()
(outdir/'results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
print(json.dumps(results,ensure_ascii=False,indent=2))
