"""Browser acceptance via real FastAPI/PG, negative synthetic dev accounts only.
Run with ACADEMY_PREVIEW=1 and local app. No requests to external endpoints."""
from pathlib import Path
import os,json,re,sys,urllib.request
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from backend.core.academy_content import question
BASE=os.environ.get("PREVIEW_URL","http://127.0.0.1:5189")
assert urlparse(BASE).hostname in ("127.0.0.1","localhost")
DEV=int(os.getenv("ACADEMY_DEV","987")); assert 1<=DEV<=1000
OUT=Path(os.environ.get("ACADEMY_QA_OUT","../academy-browser-qa"));OUT.mkdir(parents=True,exist_ok=True)
HEAD={"Authorization":f"tma dev=-{DEV}","X-Timezone":"UTC","Content-Type":"application/json"}
PROFILE={"sex":"male","birth_year":1998,"height_cm":182,"weight_kg":78.4,"activity":"moderate","goal":"weight_loss"}
def req(path,method="GET",body=None,dev=DEV):
    with urllib.request.urlopen(urllib.request.Request(BASE+path,method=method,headers={**HEAD,"Authorization":f"tma dev=-{dev}"},data=json.dumps(body).encode() if body is not None else None),timeout=15) as res:return json.loads(res.read() or "{}")
req("/api/auth","POST");req("/api/consent","POST",{"health":False});req("/api/profile","PUT",PROFILE)
req("/api/settings","PUT",{"theme":"dark","accent":"#a98bff"})
initial=req("/api/economy/activate","POST")
assert initial["xp"]==0 and initial["pending"]==0 and initial["available"]==5,initial
def pick(p, wrong_critical=False):
    for group in p.locator(".academy-question").all():
        qid=group.locator("input").first.get_attribute("name");item=question(qid)
        choice=item["correct"] if not (wrong_critical and item["safety_critical"]) else next(x["id"] for x in item["options"] if x["id"]!=item["correct"])
        group.locator('input[value="'+choice+'"]').locator("xpath=..").click()
def within(p):
    assert p.evaluate("document.querySelector('.academy-overlay').scrollWidth <= document.querySelector('.academy-overlay').clientWidth+1"),"Academy horizontal overflow"
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH","/usr/bin/chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=b.new_context(viewport={"width":390,"height":844},device_scale_factor=1,has_touch=True,is_mobile=True,timezone_id="UTC")
    p=ctx.new_page();errs=[];p.on("pageerror",lambda e:errs.append(str(e)))
    p.route("https://telegram.org/**",lambda r:r.abort())
    p.goto(BASE+f"/?dev={DEV}",wait_until="domcontentloaded")
    home=p.get_by_role("button",name=re.compile("^Академия NEX"))
    home.wait_for(timeout=20000);home.click();p.locator(".academy-overlay").wait_for()
    p.get_by_role("button",name=re.compile("Питание без догадок")).wait_for()
    within(p);p.screenshot(path=str(OUT/"01-catalog-dark.png"))
    print("PASS authentic Home entry into Academy",flush=True)
    p.get_by_role("button",name=re.compile("Питание без догадок")).click()
    p.locator(".academy-lessons").wait_for()
    assert p.locator(".academy-lessons button").count()==5
    p.screenshot(path=str(OUT/"02-nutrition-course-dark.png"))
    for i in range(5):
        p.locator(".academy-lessons button").nth(i).click()
        p.get_by_role("button",name="Начать практику").wait_for()
        within(p)
        if i==1:
            p.locator('input[type="range"]').fill("75")
            assert p.locator("output").inner_text()=="180 ккал"
            p.screenshot(path=str(OUT/"03-label-interactive-dark.png"))
        p.get_by_role("button",name="Начать практику").click()
        pick(p);p.get_by_role("button",name="Проверить ответы").click()
        p.get_by_text("Урок освоен",exact=True).wait_for()
        if i==1:p.screenshot(path=str(OUT/"04-lesson-feedback-dark.png"))
        p.get_by_role("button",name="Назад",exact=True).click()
        p.get_by_role("button",name="Назад",exact=True).click()
        p.locator(".academy-lessons").wait_for()
    # Real failure at safety-critical question despite 4/5.
    p.get_by_role("button",name=re.compile("Начать экзамен")).click();p.locator(".academy-question").first.wait_for()
    assert p.locator(".academy-question").count()==5
    pick(p,wrong_critical=True);p.get_by_role("button",name="Проверить экзамен").click()
    p.get_by_text("Давай разберёмся",exact=True).wait_for()
    assert req("/api/economy")["pending"]==0
    p.screenshot(path=str(OUT/"05-safety-review.png"))
    p.get_by_role("button",name="Новая попытка").click()
    p.locator(".academy-question").first.wait_for()
    pick(p);p.get_by_role("button",name="Проверить экзамен").click();p.get_by_text("+5 алмазов",exact=True).wait_for()
    p.screenshot(path=str(OUT/"06-exam-reward-dark.png"))
    assert req("/api/economy")["pending"]==5 and req("/api/economy")["xp"]==0 and req("/api/economy")["qualified_14"]==0
    p.get_by_role("button",name=re.compile("Моя коллекция")).click()
    p.get_by_text("Осознанное питание",exact=True).wait_for()
    p.get_by_role("button",name="Выйти из Академии").click()
    p.get_by_role("button",name="Питание",exact=True).click()
    p.get_by_role("button",name=re.compile("Как понимать этикетки")).click()
    p.get_by_role("button",name="Без подсчёта калорий").wait_for()
    p.get_by_role("button",name="Без подсчёта калорий").click()
    p.locator(".academy-lessons button").nth(1).click()
    p.get_by_role("button",name="Начать практику").wait_for()
    assert "ккал" not in p.locator(".academy-overlay").inner_text().lower()
    p.get_by_role("button",name="Выйти из Академии").click()
    assert p.locator(".food-head").is_visible()
    print("PASS 5 nutrition lessons + exam safety fail, retry and real award; alternate lesson and contextual return",flush=True)
    # Both remaining courses use the same real server and independent assessments.
    p.get_by_role("button",name="Тренировки",exact=True).click()
    p.get_by_role("button",name=re.compile("Как выбрать рабочий вес")).wait_for(timeout=20000)
    p.get_by_role("button",name=re.compile("Как выбрать рабочий вес")).click()
    p.get_by_role("button",name="Начать практику").wait_for()
    p.get_by_text("Как ощущается нагрузка",exact=True).first.wait_for()
    p.get_by_role("button",name="Выйти из Академии").click()
    p.get_by_role("button",name=re.compile("Как выбрать рабочий вес")).wait_for()
    p.get_by_role("button",name="Главная",exact=True).click()
    p.get_by_role("button",name=re.compile("Как правильно восстанавливаться")).wait_for(timeout=15000)
    p.get_by_role("button",name=re.compile("Как правильно восстанавливаться")).click()
    p.get_by_role("button",name="Начать практику").wait_for()
    p.get_by_role("button",name="Выйти из Академии").click()
    p.get_by_role("button",name=re.compile("Как правильно восстанавливаться")).wait_for()
    for title, courseid in (("Тренируйся с умом","training"),("Восстановление и сигналы тела","recovery")):
        p.get_by_role("button",name=re.compile("^Академия NEX")).click()
        p.get_by_role("button",name=re.compile(title)).click()
        p.locator(".academy-lessons").wait_for()
        p.screenshot(path=str(OUT/f"{courseid}-course.png"))
        for i in range(5):
            p.locator(".academy-lessons button").nth(i).click()
            p.get_by_role("button",name="Начать практику").wait_for()
            p.get_by_role("button",name="Начать практику").click()
            pick(p);p.get_by_role("button",name="Проверить ответы").click()
            p.get_by_text("Урок освоен",exact=True).wait_for()
            p.get_by_role("button",name="Назад",exact=True).click()
            p.get_by_role("button",name="Назад",exact=True).click()
            p.locator(".academy-lessons").wait_for()
        p.get_by_role("button",name=re.compile("Начать экзамен")).click()
        p.locator(".academy-question").first.wait_for()
        assert p.locator(".academy-question").count()==5
        pick(p);p.get_by_role("button",name="Проверить экзамен").click()
        p.get_by_text("+5 алмазов",exact=True).wait_for()
        p.screenshot(path=str(OUT/f"{courseid}-reward.png"))
        p.get_by_role("button",name=re.compile("Моя коллекция")).click()
        if courseid=="recovery":
            p.get_by_text("Все три курса освоены",exact=True).wait_for()
            assert p.get_by_text(re.compile(r"Освоено · \d{2}\.\d{2}\.\d{2}")).count()==3
            p.screenshot(path=str(OUT/"all-badges.png"))
        p.get_by_role("button",name="Выйти из Академии").click()
        print(f"PASS five {courseid} lessons, authentic exam and reward",flush=True)
    state=req("/api/academy");wallet=req("/api/economy")
    assert state["completed_count"]==3 and state["all_badges"] and wallet["pending"]==15 and wallet["xp"]==0 and wallet["qualified_14"]==0,(state,wallet)
    print("PASS 15 lessons, three courses, collection completion and 15 pending diamonds; zero XP/qualified days",flush=True)
    for theme in ("light","dark"):
        req("/api/settings","PUT",{"theme":theme})
        for width in (320,390,430):
            p.set_viewport_size({"width":width,"height":844})
            p.goto(BASE+f"/?dev={DEV}&open=academy",wait_until="domcontentloaded")
            p.locator(".academy-overview").wait_for(timeout=20000)
            assert p.evaluate("document.documentElement.dataset.theme") == theme
            within(p);p.screenshot(path=str(OUT/f"catalog-{theme}-{width}.png"))
    assert not errs,errs
    print("PASS deep-linked Academy on 320/390/430 in dark/light; no JS exceptions",flush=True)
    b.close()
