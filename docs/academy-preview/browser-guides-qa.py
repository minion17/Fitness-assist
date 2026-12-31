"""Real Academy editorial browser QA. Only local synthetic accounts, no external auth."""
from pathlib import Path
import os,json,re,sys,urllib.request,io
from PIL import Image
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from backend.core.academy_content import question
from backend.core import academy_guides  # register guide question bank; answer oracle for synthetic QA
BASE=os.environ.get("PREVIEW_URL","http://127.0.0.1:5189")
assert urlparse(BASE).hostname in ("127.0.0.1","localhost")
DEV=int(os.getenv("ACADEMY_DEV","987"));assert 2<=DEV<=1000
OUT=Path(os.environ.get("ACADEMY_QA_OUT","../academy-guide-browser"));OUT.mkdir(parents=True,exist_ok=True)
PROFILE={"sex":"male","birth_year":1998,"height_cm":182,"weight_kg":78.4,"activity":"moderate","goal":"weight_loss"}
def req(path,method="GET",body=None,dev=DEV):
    with urllib.request.urlopen(urllib.request.Request(BASE+path,method=method,headers={"Authorization":f"tma dev=-{dev}","X-Timezone":"UTC","Content-Type":"application/json"},data=json.dumps(body).encode() if body is not None else None),timeout=15) as res:return json.loads(res.read() or "{}")
def seed(dev):
    req("/api/auth","POST",dev=dev);req("/api/consent","POST",{"health":False},dev=dev);req("/api/profile","PUT",PROFILE,dev=dev);req("/api/settings","PUT",{"theme":"dark","accent":"#a98bff"},dev=dev)
    assert req("/api/economy/activate","POST",dev=dev)["pending"]==0
def open_catalog(p,dev=DEV):
    p.goto(BASE+f"/?dev={dev}&open=academy",wait_until="domcontentloaded")
    p.locator(".guide-catalog-list").wait_for(timeout=20000)
def open_guide(p,title):p.get_by_role("button",name=title,exact=True).click();p.locator(".guide-article").wait_for()
def within(p):
    metrics=p.evaluate("""()=>{const e=document.querySelector('.academy-overlay');return [e.scrollWidth,e.clientWidth,Array.from(e.querySelectorAll('*')).filter(x=>x.getBoundingClientRect().right>e.clientWidth+1).slice(0,6).map(x=>x.className)]}""")
    assert metrics[0]<=metrics[1]+1,("Horizontal Academy overflow",metrics)
    assert p.evaluate("""()=>Array.from(document.querySelectorAll('.guide-poster h2,.guide-section h2,.guide-figure')).every(e=>e.scrollWidth<=e.clientWidth+1)"""),"Guide element overflow"
def visual_scene_check(p):
    assert p.locator(".guide-scene-art").count()==2
    for scene in p.locator(".guide-scene-art").all():
        scene.scroll_into_view_if_needed()
        p.wait_for_function("Array.from(document.querySelectorAll('.guide-scene-art img')).filter(x=>x.getBoundingClientRect().top<innerHeight).every(x=>x.complete&&x.naturalWidth>0)")
        assert scene.get_attribute("aria-label")
    p.evaluate("document.querySelector('.academy-overlay').scrollTop=0")
    assert p.evaluate("""()=>{const h=document.querySelector('.guide-poster'),t=h.querySelector('h2').getBoundingClientRect(),m=h.querySelector('.guide-poster-portrait').getBoundingClientRect(),b=h.getBoundingClientRect();return b.height<240&&t.right<=m.left+1&&Math.abs((t.top+t.bottom)/2-(m.top+m.bottom)/2)<55}"""),"Hero is compact and its art/title share a horizontal row"
def full_capture(p,path):
    # Stitch actually displayed viewport pixels at measured scroll offsets. The
    # sticky header appears once; no CSS changes or mock layout are needed.
    el=p.locator(".academy-overlay")
    origin=el.evaluate("e=>e.scrollTop")
    el.evaluate("e=>e.scrollTop=0");p.wait_for_timeout(80)
    first=Image.open(io.BytesIO(p.screenshot(animations="disabled"))).convert("RGB")
    w,h=first.size;frames=[first];offset=0
    max_scroll=el.evaluate("e=>e.scrollHeight-e.clientHeight")
    while offset<max_scroll:
        target=min(max_scroll,offset+h-100)
        el.evaluate("(e,y)=>e.scrollTop=y",target);p.wait_for_timeout(65)
        actual=el.evaluate("e=>e.scrollTop")
        if actual<=offset:break
        delta=int(actual-offset)
        assert 0<delta<=h-80,(actual,offset,h)
        snap=Image.open(io.BytesIO(p.screenshot(animations="disabled"))).convert("RGB")
        frames.append(snap.crop((0,h-delta,w,h)));offset=actual
    assert offset>=max_scroll-1,(offset,max_scroll)
    out=Image.new("RGB",(w,sum(f.height for f in frames)))
    y=0
    for f in frames:out.paste(f,(0,y));y+=f.height
    out.save(path)
    el.evaluate("(e,y)=>e.scrollTop=y",origin)
def pick(p,first_only=False,wrong_critical=False):
    for group in p.locator(".academy-question").all():
        qid=group.locator("input").first.get_attribute("name");item=question(qid)
        choice=item["correct"] if not (wrong_critical and item["safety_critical"]) else next(x["id"] for x in item["options"] if x["id"]!=item["correct"])
        group.locator('input[value="'+choice+'"]').locator("xpath=..").click()
        if first_only:return qid,choice

def screenshot_calories(p):
    for theme in ("dark","light"):
        req("/api/settings","PUT",{"theme":theme})
        for width in (320,390,430):
            p.set_viewport_size({"width":width,"height":844})
            open_catalog(p);open_guide(p,"Что такое калории?")
            assert p.evaluate("document.documentElement.dataset.theme")==theme
            p.locator(".guide-poster").wait_for()
            p.evaluate("document.querySelector('.academy-overlay').scrollTop=0")
            visual_scene_check(p);within(p);p.screenshot(path=str(OUT/f"calories-{theme}-{width}-hero.png"))
            p.locator(".guide-energy").scroll_into_view_if_needed();within(p);p.screenshot(path=str(OUT/f"calories-{theme}-{width}-energy.png"))
            p.locator(".guide-label-lab").scroll_into_view_if_needed();within(p);p.screenshot(path=str(OUT/f"calories-{theme}-{width}-label.png"))
            p.locator(".guide-label-lab input").fill("150")
            assert p.locator(".guide-label-result output").inner_text()=="360 ккал"
            # Full capture for design review at each width/appearance.
            p.evaluate("document.querySelector('.academy-overlay').scrollTop=0")
            full_capture(p,OUT/f"calories-{theme}-{width}-full.png")
            assert p.locator(".guide-section").count()>=4 and p.get_by_role("button",name=re.compile("^Проверить знания")).count()==1
            assert p.locator(".academy-lessons").count()==0 and p.get_by_text("3–6 минут").count()==0
    print("PASS coherent calories guide, hero/diagrams/label full captures at 320/390/430 light/dark; 150 g = 360 kcal; no lesson slicing",flush=True)

def screenshot_other_guides(p):
    for theme in ("dark","light"):
        req("/api/settings","PUT",{"theme":theme})
        for width in (320,390,430):
            p.set_viewport_size({"width":width,"height":844})
            for title,courseid,required in (("Зачем тренироваться?","training",(".guide-training-types",".guide-adaptation",".guide-comparison",".guide-week-lines")),("Как восстанавливаться?","recovery",(".guide-recovery-cycle",".guide-macros",".guide-signal-lab"))):
                open_catalog(p);open_guide(p,title)
                p.evaluate("document.querySelector('.academy-overlay').scrollTop=0")
                visual_scene_check(p);within(p);p.screenshot(path=str(OUT/f"{courseid}-{theme}-{width}-hero.png"))
                for selector in required:
                    graphic=p.locator(selector)
                    assert graphic.count()==1,selector
                    graphic.scroll_into_view_if_needed();within(p)
                    if width==390:p.screenshot(path=str(OUT/f"{courseid}-{theme}-{selector[1:]}.png"))
                full_capture(p,OUT/f"{courseid}-{theme}-{width}-full.png")
                assert p.locator(".guide-section").count()>=4 and p.get_by_role("button",name=re.compile("^Проверить знания")).count()==1
    print("PASS distinct training and recovery posters, diagrams and editorial reading across 320/390/430 dark/light",flush=True)

def close(p):p.get_by_role("button",name="Выйти из Академии").click()
def resume(p):p.get_by_role("button",name=re.compile("^Продолжить обучение")).click()
def exam(p):p.get_by_role("button",name=re.compile("^(Проверить знания|Повторить проверку знаний)")).click();p.locator(".academy-question").first.wait_for()
def answer_exam(p,wrong=False):
    pick(p,wrong_critical=wrong)
    p.get_by_role("button",name="Проверить ответы").click()
    p.locator(".academy-result").wait_for()
def picked(p,qid,choice):return p.locator(f'input[name="{qid}"][value="{choice}"]').is_checked()

def flow(p):
    req("/api/settings","PUT",{"theme":"dark"})
    p.set_viewport_size({"width":390,"height":844})
    open_catalog(p);assert p.locator(".guide-catalog-card").count()==3
    p.screenshot(path=str(OUT/"catalog-dark.png"))
    open_guide(p,"Зачем тренироваться?")
    p.get_by_role("button",name="Ощущение нагрузки").click()
    assert p.get_by_text("Даже при тех же повторениях",exact=False).is_visible()
    p.get_by_role("button",name="В зале",exact=True).click()
    assert p.get_by_text("В силовой день: подходящие движения",exact=False).is_visible()
    exam(p);assert len(p.locator(".academy-question").all())==5
    answer_exam(p,wrong=True);assert p.get_by_text("Давай разберёмся",exact=True).is_visible() and req("/api/economy")["pending"]==0
    p.get_by_role("button",name=re.compile("Новая попытка")).click();p.locator(".academy-question").first.wait_for();answer_exam(p);p.get_by_text("+5 алмазов",exact=True).wait_for()
    close(p);open_catalog(p);open_guide(p,"Как восстанавливаться?")
    p.get_by_role("button",name="Тревожный сигнал").click();assert p.get_by_text("Прекратить нагрузку и срочно обратиться",exact=False).is_visible()
    p.screenshot(path=str(OUT/"recovery-safety-interactive.png"))
    exam(p);answer_exam(p);p.get_by_text("+5 алмазов",exact=True).wait_for()
    assert req("/api/economy")["pending"]==10
    close(p);open_catalog(p);open_guide(p,"Что такое калории?")
    p.get_by_role("button",name="Без подсчёта калорий").click()
    p.wait_for_function("document.querySelector('.guide-mode button:last-child').getAttribute('aria-pressed')==='true'")
    p.locator(".guide-label-lab").scroll_into_view_if_needed();p.locator(".guide-label-lab input").fill("50")
    assert p.locator(".guide-label-result output").inner_text()=="4 г белка"
    p.wait_for_timeout(100);saved=p.locator(".academy-overlay").evaluate("e=>e.scrollTop");assert saved>500
    close(p);open_catalog(p);resume(p);p.locator(".guide-article").wait_for()
    assert p.get_by_role("button",name="Без подсчёта калорий").get_attribute("aria-pressed")=="true"
    assert abs(p.locator(".academy-overlay").evaluate("e=>e.scrollTop")-saved)<40
    print("PASS reading resume with selected route and real scroll position",flush=True)
    exam(p);qid,choice=pick(p,True)
    attempt=req("/api/academy/exams/start","POST",{"course_id":"nutrition","mode":"gentle","guide":True})
    assert all(q["id"].startswith("guide:nutrition:") for q in attempt["questions"])
    close(p);open_catalog(p);resume(p);p.locator(".academy-question").first.wait_for()
    assert picked(p,qid,choice) and p.locator("input:checked").count()==1
    assert req("/api/academy/exams/start","POST",{"course_id":"nutrition","mode":"gentle","guide":True})["attempt_id"]==attempt["attempt_id"]
    p.screenshot(path=str(OUT/"nutrition-resumed-exam.png"))
    other=DEV-1;seed(other);open_catalog(p,other);open_guide(p,"Что такое калории?")
    assert p.get_by_role("button",name="С расчётом калорий").get_attribute("aria-pressed")=="true"
    exam(p);assert p.locator("input:checked").count()==0
    open_catalog(p);resume(p);p.locator(".academy-question").first.wait_for();assert picked(p,qid,choice)
    key=f"fa.academy.draft:-{DEV}";close(p)
    p.evaluate("(k)=>{const d=JSON.parse(sessionStorage.getItem(k));d.scope.version='obsolete';sessionStorage.setItem(k,JSON.stringify(d))}",key)
    open_catalog(p);resume(p);p.locator(".academy-question").first.wait_for();assert p.locator("input:checked").count()==0
    pick(p,True);close(p)
    p.evaluate("(k)=>{const d=JSON.parse(sessionStorage.getItem(k));d.scope.id='foreign';sessionStorage.setItem(k,JSON.stringify(d))}",key)
    open_catalog(p);resume(p);p.locator(".academy-question").first.wait_for();assert p.locator("input:checked").count()==0
    answer_exam(p);p.get_by_text("+5 алмазов",exact=True).wait_for()
    wallet=req("/api/economy");state=req("/api/academy")
    assert wallet["pending"]==15 and wallet["xp"]==0 and wallet["qualified_14"]==0 and state["all_badges"]
    assert all(c["mastered_count"]==0 for c in state["courses"])
    p.get_by_role("button",name=re.compile("Моя коллекция")).click();p.get_by_text("Все три основы освоены").wait_for()
    p.screenshot(path=str(OUT/"all-three-badges.png"))
    close(p);open_catalog(p);open_guide(p,"Что такое калории?");exam(p);answer_exam(p);p.get_by_text("Знак уже получен",exact=True).wait_for()
    assert req("/api/economy")["pending"]==15 and req("/api/economy",dev=other)["pending"]==0
    print("PASS three guide exams alone, critical error/retry, exact draft/owner/revision isolation, all 4 signs, only +15 diamonds and zero XP/qualified",flush=True)
    close(p)
    # Contextual entry and exact origin return to established application screens.
    p.get_by_role("button",name="Питание",exact=True).click()
    p.get_by_role("button",name=re.compile("Как понимать этикетки")).click();p.locator(".guide-article").wait_for()
    assert p.locator(".guide-poster--nutrition").count()==1
    close(p);assert p.locator(".food-head").is_visible()
    p.get_by_role("button",name="Тренировки",exact=True).click()
    p.get_by_role("button",name=re.compile("Как выбрать рабочий вес")).click();p.locator(".guide-article").wait_for()
    assert p.locator(".guide-poster--training").count()==1
    close(p);p.get_by_role("button",name=re.compile("Как выбрать рабочий вес")).wait_for()
    p.get_by_role("button",name="Главная",exact=True).click()
    p.locator('main[data-screen="home"]').wait_for()
    assert p.get_by_role("button",name=re.compile("^Академия NEX")).count()==0
    assert p.get_by_role("button",name=re.compile("Как правильно восстанавливаться")).count()==0
    p.get_by_role("button",name="Профиль",exact=True).click()
    p.get_by_role("button",name=re.compile("^Академия NEX")).wait_for()
    p.screenshot(path=str(OUT/"academy-profile-entry.png"))
    p.get_by_role("button",name=re.compile("^Академия NEX")).click();p.locator(".guide-catalog-list").wait_for()
    open_guide(p,"Как восстанавливаться?");close(p)
    p.get_by_role("button",name=re.compile("^Академия NEX")).wait_for()
    assert p.locator('main[data-screen="profile"]').is_visible()
    print("PASS dedicated Academy entry only in Profile, no duplicate Home recovery/Academy; contextual nutrition/training return and Profile recovery return",flush=True)

if __name__=="__main__":
    seed(DEV)
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH","/usr/bin/chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
        ctx=b.new_context(viewport={"width":390,"height":844},device_scale_factor=1,has_touch=True,is_mobile=True,timezone_id="UTC")
        p=ctx.new_page();errs=[];p.on("pageerror",lambda e:errs.append(str(e)));p.route("https://telegram.org/**",lambda r:r.abort())
        screenshot_calories(p);screenshot_other_guides(p);flow(p)
        assert not errs,errs
        print("PASS zero browser page errors",flush=True)
        b.close()
