"""Repro/final proof for focused UX faults on distinct local synthetic accounts."""
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('uxqa',Path(__file__).with_name('browser-audit.py'))
qa=importlib.util.module_from_spec(spec);spec.loader.exec_module(qa)
def valid_target(p,d):
    qa.nav(p,'Профиль');p.get_by_role('button',name='Мои данные',exact=True).click()
    field=p.get_by_role('textbox',name='Цель по весу, кг');field.wait_for()
    field.fill('73,5');p.get_by_role('heading',name='Мои данные',exact=False).first.click()
    p.wait_for_timeout(400)
    assert qa.req('/api/profile',d)['target_weight_kg']==73.5
    p.wait_for_function("document.querySelector('.profile-overview').innerText.includes('73,5')",timeout=7000)
    qa.shot(p,'P1','valid-goal-after')
    p.reload();p.get_by_role('navigation',name='Основная навигация').wait_for()
    qa.nav(p,'Профиль');p.get_by_role('button',name='Мои данные',exact=True).click()
    field.wait_for();assert float(field.input_value().replace(',','.'))==73.5
    p.get_by_role('button',name='Убрать цель',exact=True).click();p.wait_for_timeout(500)
    assert qa.req('/api/profile',d)['target_weight_kg'] is None
    return 'valid update in MyData, persistence, explicit clear'
def guest_and_offline(p,d):
    # Keep real synthetic data cached, then test API loss and a different owner.
    qa.req('/api/water',d,'POST',{'delta_ml':250});p.reload();p.get_by_role('navigation',name='Основная навигация').wait_for()
    qa.dismiss_rewards(p);p.wait_for_timeout(500)
    p.route('**/api/bootstrap**',lambda r:r.abort())
    p.reload()
    p.get_by_text(re.compile('Показываем данные с прошлого входа')).wait_for(timeout=20000)
    qa.shot(p,'P1','offline-saved')
    p.goto(qa.BASE+'/?dev=999')
    p.get_by_text(re.compile('Нет связи. Это пример')).wait_for(timeout=20000)
    qa.nav(p,'Профиль')
    p.get_by_role('button',name='Заполнить анкету',exact=True).wait_for()
    assert not p.get_by_role('button',name='Мои данные',exact=True).count()
    p.unroute('**/api/bootstrap**')
    p.goto(qa.BASE+'/?dev=0')
    p.get_by_text('Демо-режим · пример данных',exact=True).wait_for(timeout=20000)
    assert not p.get_by_role('button',name=re.compile('Добавить воды')).count()
    qa.shot(p,'P1','guest-demo-label')
    return 'saved offline snapshot scoped to owner; different owner demo; guest label/no writes'
import re
with qa.sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=qa.os.environ['CHROMIUM_PATH'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    for i,name,f in [
        (0,'questionnaire-cancel',lambda p,d:qa.data_edit_cancel(p,d)),
        (1,'invalid-weight-goal',lambda p,d:qa.energy_invalid_target(p,d)),
        (2,'settings-back',lambda p,d:qa.profile_back(p)),
        (3,'month-deeplink-mydata',lambda p,d:qa.deep_month_profile(p,d)),
        (4,'valid-weight-goal',valid_target),
        (5,'guest-and-offline-cache',guest_and_offline),
    ]:
        d=qa.START+i;qa.seed(d,qa.HOME,False,'dark')
        c,p=qa.context(b,390,'dark',False);qa.boot(p,d)
        qa.check_step(p,'P1',name,lambda:f(p,d));c.close()
    b.close()
(qa.OUT/'results.json').write_text(qa.json.dumps({'results':qa.RESULTS,'issues':qa.ISSUES},ensure_ascii=False,indent=2,default=str))
print(qa.json.dumps({'pass':sum(r['status']=='PASS' for r in qa.RESULTS),'fail':sum(r['status']=='FAIL' for r in qa.RESULTS),'issues':qa.ISSUES},ensure_ascii=False),flush=True)
