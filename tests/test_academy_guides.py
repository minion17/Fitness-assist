"""Editorial guides: direct final test, stable legacy entitlement."""
from test_academy import academy_enabled, call, correct, balance, master
from conftest import new_user_headers

def test_calories_is_one_coherent_guide_and_final_test_without_lesson_gate(client,academy_enabled):
    h=new_user_headers()
    guide=call(client,h,"GET","/guides/nutrition")
    assert guide["title"]=="Питание, которым ты управляешь" and len(guide["sections"])>=4
    assert {s.get("figure") for s in guide["sections"]}>={"energy","balance","label"}
    assert all(s["paragraphs"] for s in guide["sections"])
    assert guide["mode"]=="standard"
    gentle=call(client,h,"GET","/guides/nutrition?mode=gentle")
    assert gentle["mode"]=="gentle" and gentle["course_id"]=="nutrition"
    a=call(client,h,"POST","/exams/start",{"course_id":"nutrition","mode":"standard","guide":True})
    assert len(a["questions"])==5
    s=call(client,h,"POST",f"/exams/{a['attempt_id']}/submit",{"answers":correct(a["questions"])})
    assert s["passed"] and s["awarded"]==5 and s["economy"]["pending"]==5
    assert s["state"]["courses"][0]["mastered_count"]==0
    assert s["economy"]["xp"]==0 and s["economy"]["qualified_14"]==0

def test_old_completion_and_new_guide_share_entitlement(client,academy_enabled,monkeypatch):
    from backend.core import academy_content as c
    current=c.VERSION;monkeypatch.setattr(c,"VERSION","2026-12-31.1")
    h=new_user_headers()
    a=master(client,h)
    done=call(client,h,"POST",f"/exams/{a['attempt_id']}/submit",{"answers":correct(a["questions"])})
    assert done["awarded"]==5
    monkeypatch.setattr(c,"VERSION",current)
    new=call(client,h,"POST","/exams/start",{"course_id":"nutrition","mode":"gentle","guide":True})
    done=call(client,h,"POST",f"/exams/{new['attempt_id']}/submit",{"answers":correct(new["questions"])})
    assert done["awarded"]==0 and balance(client,h)["pending"]==5

def test_all_three_guides_have_contextual_assessments_and_original_sources(client,academy_enabled):
    from backend.core import academy_guides as g, academy_content as c
    assert set(g.GUIDES)=={"nutrition","training","recovery"}
    assert set(g.GUIDE_EXAMS)=={("nutrition","standard"),("nutrition","gentle"),("training","standard"),("recovery","standard")}
    h=new_user_headers()
    for i,course in enumerate(("training","recovery","nutrition"),1):
        material=call(client,h,"GET",f"/guides/{course}")
        assert len(material["sections"])>=4 and sum(bool(s["figure"]) for s in material["sections"])>=3
        assert all(x["url"].startswith("https://") for x in material["sources"])
        a=call(client,h,"POST","/exams/start",{"course_id":course,"mode":"standard","guide":True})
        assert len(a["questions"])==5 and all(q["id"].startswith(f"guide:{course}:") for q in a["questions"])
        critical=next(q["id"] for q in a["questions"] if q["safety_critical"])
        bad=call(client,h,"POST",f"/exams/{a['attempt_id']}/submit",{"answers":correct(a["questions"],wrong=[critical])})
        assert bad["score"]==4 and not bad["passed"] and bad["awarded"]==0
        a2=call(client,h,"POST","/exams/start",{"course_id":course,"mode":"standard","guide":True})
        assert a2["attempt_id"]!=a["attempt_id"] and {q["id"] for q in a2["questions"]}!={q["id"] for q in a["questions"]}
        ok=call(client,h,"POST",f"/exams/{a2['attempt_id']}/submit",{"answers":correct(a2["questions"])})
        assert ok["passed"] and ok["awarded"]==5 and ok["economy"]["pending"]==i*5
        assert ok["economy"]["xp"]==0 and ok["economy"]["qualified_14"]==0
    s=call(client,h,"GET","")
    assert s["all_badges"] and s["completed_count"]==3
    assert all(course["mastered_count"]==0 for course in s["courses"])
    for variants in g.GUIDE_EXAMS.values():
        assert len(variants)==2 and len(set(variants[0]+variants[1]))==10
        for variant in variants:
            assert len(variant)==5 and any(c.question(x)["safety_critical"] for x in variant)

def test_guide_stale_server_attempt_cannot_award(client,academy_enabled,monkeypatch):
    from backend.core import academy_content as c
    h=new_user_headers()
    a=call(client,h,"POST","/exams/start",{"course_id":"recovery","mode":"standard","guide":True})
    monkeypatch.setattr(c,"VERSION","2027-01-01-guide")
    call(client,h,"POST",f"/exams/{a['attempt_id']}/submit",{"answers":correct(a["questions"])},409)
    assert balance(client,h)["pending"]==0
    fresh=call(client,h,"POST","/exams/start",{"course_id":"recovery","mode":"standard","guide":True})
    assert fresh["version"]=="2027-01-01-guide" and fresh["attempt_id"]!=a["attempt_id"]

def test_editorial_guides_address_real_decisions_without_personal_targets(client,academy_enabled):
    h=new_user_headers()
    for course,title in (
        ("training","Тело, которое не подводит"),
        ("recovery","Энергия, а не выгорание"),
        ("nutrition","Питание, которым ты управляешь"),
    ):
        guide=call(client,h,"GET",f"/guides/{course}")
        assert guide["title"]==title
        assert guide["reading_revision"]=="2027-01-01.audience"
        assert all(1<=len(s["paragraphs"])<=2 and s["bullets"] for s in guide["sections"])
        scenarios=[s["practice"] for s in guide["sections"] if s.get("practice")]
        assert len(scenarios)==1
        assert len(scenarios[0]["options"])==3
        assert all(x["text"] and x["feedback"] for x in scenarios[0]["options"])
    gentle=call(client,h,"GET","/guides/nutrition?mode=gentle")
    assert "ккал" not in str(gentle["sections"])

def test_training_guide_starts_with_actionable_outcomes_and_keeps_safety(client,academy_enabled):
    guide=call(client,new_user_headers(),"GET","/guides/training")
    assert len(guide["outcomes"])==3
    assert "неуязвим" not in guide["intro"]
    assert "сил" in guide["intro"] and "внуками" in guide["intro"]
    progress=next(s for s in guide["sections"] if s["id"]=="progress")
    assert progress["paragraphs"][0].startswith("Не пытайся побить рекорд каждую неделю")
    assert any("срочно обратись" in p["text"] for p in guide["sections"][-1]["bullets"])
