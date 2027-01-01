"""Synthetic proof of health-consent withdrawal UI. Never reads real accounts or emits lab values."""
import importlib.util,os,json,re
from pathlib import Path
spec=importlib.util.spec_from_file_location('uxqa',Path(__file__).with_name('browser-audit.py'))
qa=importlib.util.module_from_spec(spec);spec.loader.exec_module(qa)
def state(dev):
    auth=qa.req('/api/auth',dev,'POST')
    profile=qa.req('/api/profile',dev)
    diary=qa.req('/api/health-diary',dev)
    return {'health_consent':auth['settings']['health_consent'],'allergy_count':len(profile.get('allergies') or []),'diary_consent':diary['consent'],'lab_count':len(diary['labs'])}
def open_privacy(p):
    qa.nav(p,'Профиль');p.get_by_role('button',name=re.compile('^Настройки')).click()
    p.get_by_text('Данные и конфиденциальность',exact=True).click()
def toggle(p):
    p.locator('.privacy-card').get_by_text(re.compile('^Учитывать (аллергии и травмы|данные о здоровье)$')).click()
if __name__=='__main__':
    dev=qa.START
    qa.seed(dev,qa.HEALTH,True,'dark')
    with qa.sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
        c,p=qa.context(b,390,'dark',False);qa.boot(p,dev);qa.health_lab(p,dev);open_privacy(p)
        before=state(dev);assert before=={'health_consent':True,'allergy_count':1,'diary_consent':True,'lab_count':1},before
        qa.shot(p,'privacy','before-toggle')
        toggle(p);p.wait_for_timeout(650)
        observed=state(dev)
        if os.getenv('UX_PRIVACY_EXPECT','before')=='before':
            # Confirm the exact destructive baseline behavior, not a generic UI complaint.
            assert observed=={'health_consent':False,'allergy_count':0,'diary_consent':False,'lab_count':0},observed
            assert not p.get_by_role('dialog',name=re.compile('Отозвать')).count()
            qa.shot(p,'privacy','baseline-immediate-delete')
            print('REPRO: one checkbox click, no confirmation, synthetic consent and record counts changed',before,'->',observed,flush=True)
        else:
            assert observed==before,observed
            dialog=p.get_by_role('dialog',name='Отозвать согласие?');dialog.wait_for()
            qa.shot(p,'privacy','confirmation')
            dialog.get_by_role('button',name='Отмена',exact=True).click()
            assert state(dev)==before
            toggle(p);dialog.wait_for();dialog.get_by_role('button',name='Отозвать и удалить данные',exact=True).click()
            dialog.wait_for(state='hidden');after=state(dev)
            assert after=={'health_consent':False,'allergy_count':0,'diary_consent':False,'lab_count':0},after
            qa.shot(p,'privacy','after-explicit-confirmation')
            toggle(p);p.wait_for_timeout(550);assert state(dev)['health_consent'] is True and state(dev)['lab_count']==0
            print('PASS: cancel preserves counts; explicit withdrawal deletes counts; giving consent requires no extra step; no records restored',before,after,flush=True)
        c.close();b.close()
