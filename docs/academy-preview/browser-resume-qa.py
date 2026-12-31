"""Real browser/HTTP/PostgreSQL interruption checks; synthetic accounts only."""
from pathlib import Path
import os,json,re,sys,urllib.request
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from backend.core.academy_content import question
BASE=os.environ.get("PREVIEW_URL","http://127.0.0.1:5189")
assert urlparse(BASE).hostname in ("127.0.0.1","localhost")
DEV=int(os.getenv("ACADEMY_DEV","987"));OTHER=DEV-1
assert 2<=DEV<=1000
OUT=Path(os.environ.get("ACADEMY_QA_OUT","../academy-resume-browser"));OUT.mkdir(parents=True,exist_ok=True)
PROFILE={"sex":"male","birth_year":1998,"height_cm":182,"weight_kg":78.4,"activity":"moderate","goal":"weight_loss"}
def req(path,method="GET",body=None,dev=DEV):
    with urllib.request.urlopen(urllib.request.Request(BASE+path,method=method,headers={"Authorization":f"tma dev=-{dev}","X-Timezone":"UTC","Content-Type":"application/json"},data=json.dumps(body).encode() if body is not None else None),timeout=15) as res:return json.loads(res.read() or "{}")
for user in (DEV,OTHER):
    req("/api/auth","POST",dev=user);req("/api/consent","POST",{"health":False},dev=user);req("/api/profile","PUT",PROFILE,dev=user)
    req("/api/settings","PUT",{"theme":"dark","accent":"#a98bff"},dev=user)
    assert req("/api/economy/activate","POST",dev=user)["pending"]==0

def open_home(p,user=DEV):
    p.goto(BASE+f"/?dev={user}",wait_until="domcontentloaded")
    p.get_by_role("button",name=re.compile("^Академия NEX")).wait_for(timeout=20000)
def reopen(p):
    if p.locator(".academy-overlay").count():
        p.get_by_role("button",name="Выйти из Академии").click()
    p.get_by_role("button",name=re.compile("^Академия NEX")).click()
    p.get_by_role("button",name=re.compile("Питание без догадок")).wait_for()
def course(p):
    p.get_by_role("button",name=re.compile("Питание без догадок")).click()
    p.get_by_role("button",name="Без подсчёта калорий").wait_for()
def resume(p):
    p.get_by_role("button",name=re.compile("^Продолжить обучение")).click()
    p.locator(".academy-question").first.wait_for()
def pick(p,first_only=False):
    for group in p.locator(".academy-question").all():
        qid=group.locator("input").first.get_attribute("name");choice=question(qid)["correct"]
        group.locator('input[value="'+choice+'"]').locator("xpath=..").click()
        if first_only:return (qid,choice)
def picked(p,qid,choice):
    return p.locator(f'input[name="{qid}"][value="{choice}"]').is_checked()
def finish_practice(p):
    pick(p);p.get_by_role("button",name="Проверить ответы").click();p.get_by_text("Урок освоен",exact=True).wait_for()
def close(p):p.get_by_role("button",name="Выйти из Академии").click()

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH","/usr/bin/chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx=b.new_context(viewport={"width":390,"height":844},device_scale_factor=1,has_touch=True,is_mobile=True,timezone_id="UTC")
    p=ctx.new_page();errs=[];p.on("pageerror",lambda e:errs.append(str(e)))
    p.route("https://telegram.org/**",lambda r:r.abort())
    open_home(p);reopen(p);course(p)
    p.get_by_role("button",name="Без подсчёта калорий").click()
    close(p);reopen(p);course(p)
    assert p.get_by_role("button",name="Без подсчёта калорий").get_attribute("aria-pressed")=="true"
    p.locator(".academy-lessons button").nth(1).click()
    p.get_by_role("button",name="Начать практику").click()
    qid,choice=pick(p,True)
    close(p);reopen(p);resume(p)
    assert picked(p,qid,choice) and p.locator("input:checked").count()==1
    assert "ккал" not in p.locator(".academy-overlay").inner_text().lower()
    p.screenshot(path=str(OUT/"01-resumed-gentle-practice.png"))
    open_home(p);reopen(p);resume(p)
    assert picked(p,qid,choice)
    print("PASS gentle mode survives close, practice resumes at actual lesson with selected choice even after reload",flush=True)
    # Different account in same tab has its own mode, resume pointer and draft.
    open_home(p,OTHER);reopen(p);course(p)
    assert p.get_by_role("button",name="С примерами калорий").get_attribute("aria-pressed")=="true"
    p.locator(".academy-lessons button").nth(1).click();p.get_by_role("button",name="Начать практику").click()
    assert p.locator("input:checked").count()==0
    open_home(p);reopen(p);resume(p)
    assert picked(p,qid,choice)
    finish_practice(p)
    close(p);reopen(p)
    p.get_by_role("button",name=re.compile("^Продолжить обучение")).click()
    p.get_by_role("button",name="Начать практику").wait_for()
    assert p.locator(".academy-lesson-hero h2").inner_text()!=req("/api/academy")["courses"][0]["lessons"][1]["title"]
    print("PASS account switch isolates mode, pointer and selections; completed lesson not resumed",flush=True)
    close(p);reopen(p);course(p)
    # Complete rest via the real UI. Completed lesson remains marked.
    for i in (0,2,3,4):
        p.locator(".academy-lessons button").nth(i).click()
        p.get_by_role("button",name="Начать практику").click();finish_practice(p)
        p.get_by_role("button",name="Назад",exact=True).click();p.get_by_role("button",name="Назад",exact=True).click()
        p.locator(".academy-lessons").wait_for()
    assert req("/api/academy")["courses"][0]["mastered_count"]==5
    p.get_by_role("button",name=re.compile("Начать экзамен")).click();p.locator(".academy-question").first.wait_for()
    attempt=req("/api/academy/exams/start","POST",{"course_id":"nutrition","mode":"gentle"})
    qid,choice=pick(p,True)
    close(p);reopen(p);resume(p)
    assert picked(p,qid,choice) and p.locator("input:checked").count()==1
    assert req("/api/academy/exams/start","POST",{"course_id":"nutrition","mode":"gentle"})["attempt_id"]==attempt["attempt_id"]
    open_home(p);reopen(p);resume(p)
    assert picked(p,qid,choice)
    p.screenshot(path=str(OUT/"02-resumed-exam.png"))
    # Simulate old persisted browser version/attempt; server stays real and returns current questions.
    key=f"fa.academy.draft:-{DEV}"
    close(p)
    p.evaluate("(key)=>{const d=JSON.parse(sessionStorage.getItem(key));d.scope.version='obsolete';sessionStorage.setItem(key,JSON.stringify(d))}",key)
    reopen(p);resume(p);assert p.locator("input:checked").count()==0
    pick(p,True);close(p)
    p.evaluate("(key)=>{const d=JSON.parse(sessionStorage.getItem(key));d.scope.id='different-attempt';sessionStorage.setItem(key,JSON.stringify(d))}",key)
    reopen(p);resume(p);assert p.locator("input:checked").count()==0
    print("PASS active server exam resumes same attempt; foreign attempt and obsolete content drafts ignored",flush=True)
    pick(p);p.get_by_role("button",name="Проверить экзамен").click();p.get_by_text("+5 алмазов",exact=True).wait_for()
    assert req("/api/economy")["pending"]==5
    p.screenshot(path=str(OUT/"03-completed-exam.png"))
    # Reopen after completed exam, deliberately retake and verify no repeat payment.
    close(p);reopen(p);course(p);p.get_by_role("button",name=re.compile("Пройти экзамен снова")).click()
    p.locator(".academy-question").first.wait_for()
    assert p.locator("input:checked").count()==0
    pick(p);p.get_by_role("button",name="Проверить экзамен").click();p.get_by_text("Знак уже получен",exact=True).wait_for()
    wallet=req("/api/economy");assert wallet["pending"]==5 and wallet["xp"]==0 and wallet["qualified_14"]==0
    assert req("/api/economy",dev=OTHER)["pending"]==0
    print("PASS real completed reward is idempotent after interruption and repeat; XP/qualified unchanged",flush=True)
    assert not errs,errs
    b.close()
