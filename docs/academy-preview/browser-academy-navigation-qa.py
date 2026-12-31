"""Real synthetic navigation checks for Profile Academy FAQ and MyData health."""
from pathlib import Path
import os,re,sys,json,urllib.request
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
BASE=os.environ.get("PREVIEW_URL","http://127.0.0.1:5189")
assert urlparse(BASE).hostname in ("127.0.0.1","localhost")
DEV=int(os.getenv("ACADEMY_DEV","994"));assert 1<=DEV<=1000
OUT=Path(os.environ.get("ACADEMY_QA_OUT","../academy-routing-browser"));OUT.mkdir(parents=True,exist_ok=True)
PROFILE={"sex":"male","birth_year":1998,"height_cm":182,"weight_kg":78.4,"activity":"moderate","goal":"weight_loss"}
def req(path,method="GET",body=None):
    with urllib.request.urlopen(urllib.request.Request(BASE+path,method=method,headers={"Authorization":f"tma dev=-{DEV}","X-Timezone":"UTC","Content-Type":"application/json"},data=json.dumps(body).encode() if body is not None else None),timeout=15) as res:return json.loads(res.read() or "{}")
req("/api/auth","POST");req("/api/consent","POST",{"health":False});req("/api/profile","PUT",PROFILE);req("/api/settings","PUT",{"theme":"dark","accent":"#a98bff"})
req("/api/economy/activate","POST")
faq=req("/api/faq");assert len(faq["topics"])>5 and len(faq["items"])>20
faq_item=next(q for q in faq["items"] if q["id"]==510)
habit_items=[q for q in faq["items"] if q["topic"]=="change_habits"]
assert habit_items
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH","/usr/bin/chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=b.new_context(viewport={"width":390,"height":844},device_scale_factor=1,has_touch=True,is_mobile=True,timezone_id="UTC")
    p=ctx.new_page();errs=[];p.on("pageerror",lambda e:errs.append(str(e)));p.route("https://telegram.org/**",lambda r:r.abort())
    p.goto(BASE+f"/?dev={DEV}",wait_until="domcontentloaded")
    p.get_by_role("button",name="Профиль",exact=True).wait_for(timeout=20000)
    p.get_by_role("button",name="Профиль",exact=True).click()
    p.get_by_role("button",name=re.compile("^Академия NEX")).wait_for(timeout=20000)
    assert p.get_by_role("button",name=re.compile("^Частые вопросы")).count()==0 and p.get_by_role("button",name=re.compile("Моё здоровье")).count()==0
    p.screenshot(path=str(OUT/"01-profile-consolidated.png"))
    p.get_by_role("button",name=re.compile("^Академия NEX")).click();p.locator(".guide-catalog-list").wait_for()
    p.get_by_role("button",name=re.compile("^Частые вопросы")).click();p.locator(".faq-topics").wait_for()
    assert p.locator(".academy-overlay .faq-topics button").count()==len(faq["topics"])
    p.screenshot(path=str(OUT/"02-academy-faq.png"))
    p.get_by_role("searchbox",name="Поиск по вопросам").fill(faq_item["q"])
    p.get_by_role("button",name=faq_item["q"],exact=True).click()
    assert p.locator(".faq-a").first.is_visible()
    if faq_item.get("src_url"):assert p.locator(".faq-a a").count()>=1
    p.screenshot(path=str(OUT/"03-academy-faq-answer.png"))
    p.get_by_role("button",name="Назад",exact=True).click();p.locator(".guide-catalog-list").wait_for()
    p.get_by_role("button",name="Выйти из Академии").click()
    print(f"PASS Profile → Academy → existing searchable FAQ ({len(faq['topics'])} topics, {len(faq['items'])} answers), source and back; no standalone duplicate",flush=True)
    p.get_by_role("button",name="Мои данные",exact=True).click()
    p.locator('main[data-screen="progress"]').wait_for()
    p.get_by_role("button",name=re.compile("Моё здоровье")).wait_for()
    p.locator(".profile-health-row").scroll_into_view_if_needed();p.screenshot(path=str(OUT/"04-mydata-health-entry.png"))
    p.get_by_role("button",name=re.compile("Моё здоровье")).click()
    p.locator(".health-preview").wait_for()
    assert p.get_by_role("heading",name="Моё здоровье").count()==1
    p.get_by_text("Анализы и мои БАДы",exact=True).wait_for()
    p.screenshot(path=str(OUT/"05-health-return.png"))
    p.get_by_role("button",name="Мои данные",exact=True).click()
    p.get_by_role("button",name=re.compile("Моё здоровье")).wait_for()
    assert p.locator('main[data-screen="progress"]').is_visible() and p.locator(".profile-overview").is_visible()
    diary=req("/api/health-diary");assert not diary["consent"] and not diary["labs"] and not diary["supplements"]
    print("PASS Health diary now in MyData with back to Body, no health-write or consent change",flush=True)
    p.get_by_role("button",name="Главная",exact=True).click()
    assert p.get_by_role("button",name=re.compile("^Академия NEX")).count()==0
    p.get_by_role("button",name=re.compile("^Привычки")).first.click()
    p.get_by_role("button",name=re.compile("Хочу изменить привычки")).click()
    p.locator(".academy-overlay .faq-list").wait_for()
    assert p.get_by_role("button",name=habit_items[0]["q"],exact=True).count()==1
    p.get_by_role("button",name="Назад",exact=True).click()
    p.get_by_role("button",name=re.compile("Хочу изменить привычки")).wait_for()
    assert p.locator(".academy-overlay").count()==0
    print("PASS habits deep link opens exact FAQ topic inside Academy; back returns to habits",flush=True)
    p.get_by_role("button",name="Тренировки",exact=True).click()
    p.get_by_role("button",name="Программы",exact=True).click()
    p.get_by_role("searchbox",name="Поиск программ").wait_for(timeout=20000)
    p.get_by_role("searchbox",name="Поиск программ").fill("Full Body")
    p.get_by_role("button",name="Посмотреть тренировки",exact=True).first.click()
    p.get_by_role("button",name=re.compile("Как заниматься и прогрессировать")).click()
    p.locator(".academy-overlay .faq-list").wait_for()
    target=p.get_by_role("button",name=faq_item["q"],exact=True);assert target.get_attribute("aria-expanded")=="true"
    p.screenshot(path=str(OUT/"06-context-training-faq.png"))
    p.get_by_role("button",name="Назад",exact=True).click()
    p.get_by_role("button",name=re.compile("Как заниматься и прогрессировать")).wait_for()
    assert p.locator(".ready-program-page").is_visible() and not p.locator(".academy-overlay").count()
    print("PASS training deep link opens exact question inside Academy; back returns to program preview",flush=True)
    assert not errs,errs
    b.close()
