"""Academy acceptance: real signed Telegram API requests + local PostgreSQL."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from io import BytesIO
from zipfile import ZipFile
from sqlalchemy import select
import pytest
from conftest import new_user_headers

@pytest.fixture
def academy_enabled(monkeypatch):
    from backend.core.config import settings
    monkeypatch.setattr(settings, "economy_v2", True)
    if hasattr(settings, "academy_preview"): monkeypatch.setattr(settings, "academy_preview", True)

def call(client, h, method, path, body=None, code=200):
    r = client.request(method, "/api/academy" + path, headers=h, json=body)
    assert r.status_code == code, r.text
    return r.json()

def correct(questions, *, wrong=()):
    from backend.core.academy_content import question
    result = {}
    for q in questions:
        assert "correct" not in q and "explanation" not in q
        key = question(q["id"])["correct"]
        result[q["id"]] = next(o["id"] for o in q["options"] if o["id"] != key) if q["id"] in wrong else key
    return result

def master(client, h, course="nutrition", mode="standard"):
    state = call(client, h, "GET", "")
    track = next(c for c in state["courses"] if c["id"] == course)
    assert len(track["lessons"]) == 5
    for outline in track["lessons"]:
        lesson = call(client,h,"GET",f"/lessons/{outline['id']}?mode={mode}")
        assert len(lesson["questions"]) >= 2
        reply = call(client,h,"POST",f"/lessons/{outline['id']}/practice",{"mode":mode,"answers":correct(lesson["questions"])})
        assert reply["passed"] and reply["state"]["courses"]
    return call(client,h,"POST","/exams/start",{"course_id":course,"mode":mode})

def balance(client,h):
    r=client.post("/api/economy/activate", headers=h)
    assert r.status_code==200,r.text
    return r.json()

def test_nutrition_course_reward_once_review_and_refresh(client,academy_enabled,monkeypatch):
    from backend.core import clock
    now=[datetime(2026,1,1,12,tzinfo=timezone.utc)]
    monkeypatch.setattr(clock,"now",lambda:now[0])
    h=new_user_headers(); b=balance(client,h)
    assert (b["xp"], b["available"], b["pending"], b["qualified_14"])==(0,5,0,0)
    # Exam cannot start before five mastered lessons; empty/forged answers cannot master.
    call(client,h,"POST","/exams/start",{"course_id":"nutrition","mode":"standard"},409)
    course=next(c for c in call(client,h,"GET","")["courses"] if c["id"]=="nutrition")
    lesson=course["lessons"][0]["id"]
    call(client,h,"POST",f"/lessons/{lesson}/practice",{"mode":"standard","answers":{}},422)
    attempt=master(client,h)
    qs=attempt["questions"]; assert len(qs)==5
    body={"answers":correct(qs)}
    first=call(client,h,"POST",f"/exams/{attempt['attempt_id']}/submit",body)
    assert first["passed"] and first["awarded"]==5 and first["score"]==5
    assert first["economy"]["pending"]==5 and first["economy"]["xp"]==0 and first["economy"]["qualified_14"]==0
    retry=call(client,h,"POST",f"/exams/{attempt['attempt_id']}/submit",body)
    assert retry["passed"] and retry["awarded"]==5  # same attempt receipt, not a second emission
    b=balance(client,h);assert (b["xp"],b["available"],b["pending"],b["qualified_14"])==(0,5,5,0)
    now[0]+=timedelta(days=1)
    review=call(client,h,"GET","/reviews")
    assert len(review["due"])==5
    l=call(client,h,"GET",f"/lessons/{lesson}")
    reviewed=call(client,h,"POST",f"/reviews/{lesson}/complete",{"mode":"standard","answers":correct(l["review_questions"])})
    assert reviewed["passed"]
    assert balance(client,h)["pending"]==5
    now[0]+=timedelta(days=1)
    b=balance(client,h);assert (b["available"],b["pending"])==(10,0)
    # Repeat in the alternative calorie-free mode; same stable course is already granted.
    second=master(client,h,mode="gentle")
    done=call(client,h,"POST",f"/exams/{second['attempt_id']}/submit",{"answers":correct(second["questions"])})
    assert done["passed"] and done["awarded"]==0
    b=balance(client,h);assert (b["xp"],b["available"],b["pending"])==(0,10,0)
    s=call(client,h,"GET","")
    assert s["completed_count"]==1 and s["courses"][0]["badge_earned"]

def test_safety_critical_4_of_5_fails_then_retry_variant_and_cross_account(client,academy_enabled):
    h=new_user_headers(); other=new_user_headers()
    attempt=master(client,h)
    assert call(client,h,"POST","/exams/start",{"course_id":"nutrition","mode":"standard"})["attempt_id"]==attempt["attempt_id"]
    qs=attempt["questions"]; critical=next(q["id"] for q in qs if q["safety_critical"])
    bad={"answers":correct(qs,wrong=[critical])}
    call(client,other,"POST",f"/exams/{attempt['attempt_id']}/submit",bad,404)
    verdict=call(client,h,"POST",f"/exams/{attempt['attempt_id']}/submit",bad)
    assert verdict["score"]==4 and not verdict["passed"] and verdict["awarded"]==0
    call(client,h,"POST",f"/exams/{attempt['attempt_id']}/submit",{"answers":correct(qs)},409)
    attempt2=call(client,h,"POST","/exams/start",{"course_id":"nutrition","mode":"standard"})
    assert attempt2["attempt_id"]!=attempt["attempt_id"] and {q["id"] for q in attempt2["questions"]}!={q["id"] for q in qs}
    ordinary=next(q["id"] for q in attempt2["questions"] if not q["safety_critical"])
    result=call(client,h,"POST",f"/exams/{attempt2['attempt_id']}/submit",{"answers":correct(attempt2["questions"],wrong=[ordinary])})
    assert result["score"]==4 and result["passed"]

def test_concurrent_course_reward_owner_serialized(client,academy_enabled):
    h=new_user_headers(); a=master(client,h)
    path=f"/exams/{a['attempt_id']}/submit"; b={"answers":correct(a["questions"])}
    with ThreadPoolExecutor(4) as ex:
        out=list(ex.map(lambda _:call(client,h,"POST",path,b),range(4)))
    assert all(r["passed"] for r in out)
    assert balance(client,h)["pending"]==5
    from backend.database.db import SessionLocal
    from backend.database.economy import RewardLedger
    uid=client.post("/api/auth",headers=h).json()["id"]
    async def ledger():
        async with SessionLocal() as s:return list(await s.scalars(select(RewardLedger).where(RewardLedger.user_id==uid,RewardLedger.key=="academy:nutrition")))
    rows=client.portal.call(ledger);assert len(rows)==1 and rows[0].delta==5

def test_academy_disabled_auth_and_stale_version(client,academy_enabled,monkeypatch):
    from backend.core import academy_content as content
    from backend.core.config import settings
    h=new_user_headers()
    assert client.get("/api/academy").status_code==401
    monkeypatch.setattr(settings,"academy_preview",False);call(client,h,"GET","",code=404)
    monkeypatch.setattr(settings,"academy_preview",True)
    a=master(client,h)
    monkeypatch.setattr(content,"VERSION","revoked-test")
    call(client,h,"POST",f"/exams/{a['attempt_id']}/submit",{"answers":correct(a["questions"])},409)
    assert balance(client,h)["pending"]==0

def test_academy_export_and_delete_owner_private(client,academy_enabled):
    from backend.api.feedback import build_export
    from backend.database.db import SessionLocal
    from backend.database.models import User
    from backend.database.academy import AcademyCompletion, AcademyMastery, AcademyExam
    h=new_user_headers(); other=new_user_headers()
    a=master(client,h)
    call(client,h,"POST",f"/exams/{a['attempt_id']}/submit",{"answers":correct(a["questions"])})
    uid=client.post("/api/auth",headers=h).json()["id"]
    assert call(client,other,"GET","")["completed_count"]==0
    async def export():
        async with SessionLocal() as s:return await build_export(s,await s.get(User,uid))
    with ZipFile(BytesIO(client.portal.call(export))) as z:
        assert "академия.json" in z.namelist() and "nutrition" in z.read("академия.json").decode()
    assert client.delete("/api/account",headers=h).status_code==204
    async def rows():
        async with SessionLocal() as s:
            return [list(await s.scalars(select(m).where(m.user_id==uid))) for m in (AcademyCompletion,AcademyMastery,AcademyExam)]
    assert client.portal.call(rows)==[[],[],[]]
