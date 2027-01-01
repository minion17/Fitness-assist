from datetime import timedelta
from conftest import PROFILE, new_user_headers
from backend.core import clock


def test_review_owner_edit_delete_and_empty(client, seeded):
    h = new_user_headers()
    other = new_user_headers()
    today = clock.today()
    day = (today-timedelta(days=1)).isoformat()
    body = {"day":day,"complete":True}
    assert client.put("/api/food-day/review",headers=h,json=body).status_code == 422
    p = client.post("/api/products",headers=h,json={"name":"Diary QA review plate","kcal":200,"protein_g":15,"fat_g":5,"carbs_g":25}).json()
    log = client.post("/api/food-logs",headers=h,json={"product_id":p["id"],"amount_g":200,"meal_type":"lunch","day":day})
    assert log.status_code==200,log.text
    assert client.put("/api/food-day/review",headers=h,json=body).json()["complete"]
    assert not client.get("/api/food-day/review",headers=other,params={"day":day}).json()["complete"]
    assert client.put("/api/food-day/review",headers=other,json=body).status_code==422
    # Adding another entry invalidates even if it is later removed.
    second = client.post("/api/food-logs",headers=h,json={"product_id":p["id"],"amount_g":100,"meal_type":"lunch","day":day})
    assert second.status_code==200, second.text
    assert not client.get("/api/food-day/review",headers=h,params={"day":day}).json()["complete"]
    assert client.put("/api/food-day/review",headers=h,json=body).json()["complete"]
    assert client.patch(f"/api/food-logs/{log.json()['id']}",headers=h,json={"amount_g":250}).status_code == 200
    assert not client.get("/api/food-day/review",headers=h,params={"day":day}).json()["complete"]
    assert client.patch(f"/api/food-logs/{log.json()['id']}",headers=h,json={"amount_g":200}).status_code == 200
    assert not client.get("/api/food-day/review",headers=h,params={"day":day}).json()["complete"]
    assert client.put("/api/food-day/review",headers=h,json=body).json()["complete"]
    assert client.delete(f"/api/food-logs/{second.json()['id']}",headers=h).status_code==200
    assert not client.get("/api/food-day/review",headers=h,params={"day":day}).json()["complete"]
    assert client.put("/api/food-day/review",headers=h,json=body).json()["complete"]
    assert not client.put("/api/food-day/review",headers=h,json={**body,"complete":False}).json()["complete"]
    assert client.put("/api/food-day/review",headers=h,json={"day":(today+timedelta(days=1)).isoformat(),"complete":True}).status_code==422


def test_opt_in_no_implicit_target_change(client):
    h=new_user_headers()
    assert client.put("/api/profile",headers=h,json=PROFILE).status_code==200
    r=client.get("/api/insights/energy",headers=h).json()
    assert r["kcal_auto"] is False and r["quality"]=="insufficient" and "suggest" not in r
    assert client.post("/api/insights/energy/auto",headers=h,json={"on":True}).json()["kcal_auto"]
    assert client.post("/api/insights/energy/apply",headers=h,json={"kcal":2000}).status_code==422
    assert client.get("/api/profile",headers=h).json()["kcal_override"] is None


def test_opt_out_keeps_existing_diary_and_norm(client, seeded):
    h=new_user_headers()
    assert client.put("/api/profile",headers=h,json=PROFILE).status_code==200
    p=client.post("/api/products",headers=h,json={"name":"Opt out QA","kcal":120,"protein_g":10,"fat_g":2,"carbs_g":14}).json()
    day=clock.today().isoformat()
    assert client.post("/api/food-logs",headers=h,json={"product_id":p["id"],"amount_g":100,"meal_type":"breakfast"}).status_code==200
    assert client.put("/api/food-day/review",headers=h,json={"day":day,"complete":True}).json()["complete"]
    assert client.post("/api/insights/energy/auto",headers=h,json={"on":True}).json()["kcal_auto"]
    before=client.get("/api/profile",headers=h).json()["kcal_override"]
    assert not client.post("/api/insights/energy/auto",headers=h,json={"on":False}).json()["kcal_auto"]
    assert client.get("/api/profile",headers=h).json()["kcal_override"]==before
    assert client.get("/api/food-day/review",headers=h,params={"day":day}).json()["complete"]
    assert client.post("/api/insights/energy/apply",headers=h,json={"kcal":2500}).status_code==422
    assert client.delete("/api/account",headers=h).status_code==204


def test_stale_bot_callbacks_do_not_offer_or_write_a_norm():
    from unittest.mock import AsyncMock
    from types import SimpleNamespace
    from backend.bot.chat import stale_norm_action
    import asyncio
    for prefix in ("kc:", "ka:"):
        call=SimpleNamespace(data=prefix+"1900",answer=AsyncMock())
        asyncio.run(stale_norm_action(call))
        call.answer.assert_awaited_once()
        assert "устарело" in call.answer.await_args.args[0]
