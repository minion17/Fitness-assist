"""Verify exact first-scene concepts at three mobile widths and both themes."""
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("guide_qa",Path(__file__).with_name("browser-guides-qa.py"))
qa=importlib.util.module_from_spec(spec);spec.loader.exec_module(qa)
qa.seed(qa.DEV)
with qa.sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=qa.os.getenv("CHROMIUM_PATH","/usr/bin/chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    p=b.new_page(viewport={"width":390,"height":844},device_scale_factor=1,has_touch=True,is_mobile=True,timezone_id="UTC")
    errors=[];p.on("pageerror",lambda e: errors.append(str(e)));p.route("https://telegram.org/**",lambda r:r.abort())
    for theme in ["dark","light"]:
        qa.req("/api/settings","PUT",{"theme":theme})
        for w in [320,390,430]:
            p.set_viewport_size({"width":w,"height":844})
            for title,course,concept in [("Что такое калории?","calories","две порции одинаковой массы"),("Зачем тренироваться?","training","лестницей, сумкой продуктов"),("Как восстанавливаться?","recovery","часы и отложенная гантель")]:
                qa.open_catalog(p);qa.open_guide(p,title);qa.visual_scene_check(p);qa.within(p)
                first=p.locator(".guide-article>.guide-scene").first
                assert concept in first.locator(".guide-scene-art").get_attribute("aria-label")
                assert first.locator(".guide-concept-prop").count()==1
                p.screenshot(path=str(qa.OUT/f"{course}-{theme}-{w}-hero.png"))
                first.scroll_into_view_if_needed()
                first.screenshot(path=str(qa.OUT/f"{course}-{theme}-{w}-concept.png"))
                assert p.get_by_role("button",name="Проверить знания",exact=True).count()==1
        print(f"PASS {theme}: all three substantive scenes at 320/390/430",flush=True)
    assert not errors,errors
    b.close()
