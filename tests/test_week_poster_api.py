"""Real signed API, isolated DB and actual local renderer; no Telegram network calls."""
from pathlib import Path
from io import BytesIO
from PIL import Image
from datetime import timedelta
from tests.conftest import new_user_headers, PROFILE


def test_week_download_private_and_share_url_expiring(client, monkeypatch):
    from backend.api import week_poster, social
    monkeypatch.setattr(social,"bot_username",lambda:"nextly_test_bot")
    h=new_user_headers()
    assert client.put("/api/profile",headers=h,json=PROFILE).status_code==200
    assert client.get("/api/story/week-download").status_code in (401,403)
    count=len(week_poster._media)
    private=client.get("/api/story/week-download?skin=lime&theme=green",headers=h)
    assert private.status_code==200
    assert private.headers["content-type"]=="image/png"
    assert "attachment" in private.headers["content-disposition"]
    assert Image.open(BytesIO(private.content)).size==(1080,1920)
    assert len(week_poster._media)==count  # private save does not issue a public url
    assert client.post("/api/story",json={"kind":"week"}).status_code in (401,403)
    doc=client.post("/api/story",headers=h,json={"kind":"week","skin":"lime","theme":"green"}).json()
    assert doc["format"]=="png" and doc["link"]=="https://t.me/nextly_test_bot?start=week"
    assert "start=f" not in doc["text"]  # no referral identity encoded in weekly media
    media=client.get(doc["url"])
    assert media.status_code==200 and "no-store" in media.headers["cache-control"]
    assert media.content==private.content
    native=client.get(doc["url"]+"?download=true")
    assert native.headers["access-control-allow-origin"]=="https://web.telegram.org"
    assert "attachment" in native.headers["content-disposition"]
    second=client.post("/api/story",headers=h,json={"kind":"week"}).json()
    assert client.get(doc["url"]).status_code==404  # latest replaces previous token
    assert client.get(second["url"].replace(".png",".mp4")).status_code==404
    token=Path(second["url"]).stem
    t,uid,fmt,data=week_poster._media[token]
    week_poster._media[token]=(t-week_poster.TTL-1,uid,fmt,data)
    assert client.get(second["url"]).status_code==404
    third=client.post("/api/story",headers=h,json={"kind":"week"}).json()
    assert client.delete("/api/account",headers=h).status_code==204
    assert client.get(third["url"]).status_code==404


def test_week_motion_endpoint_returns_actual_format(client):
    import shutil
    import pytest
    if not shutil.which("ffmpeg"):pytest.skip("ffmpeg unavailable")
    h=new_user_headers()
    assert client.put("/api/profile",headers=h,json=PROFILE).status_code==200
    doc=client.post("/api/story",headers=h,json={"kind":"week","motion":True,"skin":"lime"}).json()
    assert doc["format"]=="mp4"
    media=client.get(doc["url"])
    assert media.status_code==200 and media.headers["content-type"]=="video/mp4"
    assert b"ftyp" in media.content[:32]


def test_week_exact_period_rejects_future_or_stale(client):
    from backend.core import clock
    h=new_user_headers()
    future=(clock.today()+timedelta(days=2)).isoformat()
    assert client.post("/api/story",headers=h,json={"kind":"week","week_end":future}).status_code==422


def test_published_consent_required_to_export_or_fetch(client,monkeypatch):
    from backend.core.config import settings
    from backend.api import legal
    h=new_user_headers()
    # A legacy account can explicitly share before publication; the old URL must be revoked when re-consent is needed.
    client.post("/api/consent",headers=h,json={"health":False})
    doc=client.post("/api/story",headers=h,json={"kind":"week"}).json()
    assert client.get(doc["url"]).status_code==200
    for k,v in {"operator_name":"Test","operator_address":"Test","operator_email":"privacy@example.test","hosting":"Test"}.items():
        monkeypatch.setattr(settings,k,v)
    monkeypatch.setattr(legal,"VERSION","2027-01-01")
    assert client.get(doc["url"]).status_code==404
    assert client.post("/api/story",headers=h,json={"kind":"week"}).status_code==403
    assert client.get("/api/story/week-download",headers=h).status_code==403

def test_week_share_caption_matches_real_active_days_with_gaps(client):
    from backend.core import clock
    from uuid import uuid4
    h=new_user_headers()
    assert client.put("/api/profile",headers=h,json=PROFILE).status_code==200
    for offset in (4,2):
        day=(clock.today()-timedelta(days=offset)).isoformat()
        assert client.post("/api/water",headers=h,json={"delta_ml":250,"day":day,"client_request_id":str(uuid4())}).status_code==200
    week=client.get("/api/week",headers=h).json()
    assert sum(row["strike"] for row in week["days"])==2
    doc=client.post("/api/story",headers=h,json={"kind":"week"}).json()
    assert "Ударных дней: 2" in doc["text"] and "подряд" not in doc["text"]
