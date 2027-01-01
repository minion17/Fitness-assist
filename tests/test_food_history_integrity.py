"""Regression cases for immutable history, exact day totals and request retries."""
from datetime import date, timedelta
from uuid import uuid4
from concurrent.futures import ThreadPoolExecutor

from conftest import new_user_headers


def create_product(client,h,kcal=110,protein_g=10,fat_g=4,carbs_g=8,**more):
    r=client.post("/api/products",headers=h,json={
        "name":"Домашняя тестовая смесь","kcal":kcal,"protein_g":protein_g,"fat_g":fat_g,"carbs_g":carbs_g,**more})
    assert r.status_code==200,r.text
    return r.json()


def add_log(client,h,p,amount,**kw):
    r=client.post("/api/food-logs",headers=h,json={
        "product_id":p["id"],"amount_g":amount,"meal_type":"breakfast",**kw})
    assert r.status_code==200,r.text
    return r.json()


def diary(client,h):
    return client.get("/api/food-logs",headers=h).json()


def test_product_edit_preserves_diary_and_its_calendar_stats(client):
    h=new_user_headers();old=create_product(client,h);item=add_log(client,h,old,100)
    new=create_product(client,h,220,20,8,16)
    assert new["id"]==old["id"]
    d=diary(client,h);day=d["date"]
    assert d["items"][0]["product"]["kcal"]==110
    assert d["totals"]=={"kcal":110,"protein_g":10,"fat_g":4,"carbs_g":8}
    assert client.get("/api/food-calendar",headers=h,params={"month":day[:7]}).json()["days"][day]==110
    stats=client.get("/api/stats?days=7",headers=h).json()["days"][-1]
    assert (stats["kcal"],stats["protein"],stats["fat"],stats["carbs"])==(110,10,4,8)
    patched=client.patch(f"/api/food-logs/{item['id']}",headers=h,json={"amount_g":150}).json()
    assert (patched["kcal"],patched["protein_g"])==(165,15)
    assert add_log(client,h,new,100)["kcal"]==220
    assert diary(client,h)["totals"]["kcal"]==385


def test_tiny_portions_use_same_calorie_and_macro_aggregation(client):
    h=new_user_headers();p=create_product(client,h,130,23,12,7)
    for _ in range(10):add_log(client,h,p,1)
    d=diary(client,h);day=d["date"]
    assert d["totals"]=={"kcal":13,"protein_g":2.3,"fat_g":1.2,"carbs_g":.7}
    stats=client.get("/api/stats?days=7",headers=h).json()["days"][-1]
    assert (stats["kcal"],stats["protein"],stats["fat"],stats["carbs"])==(13,2.3,1.2,.7)
    assert client.get("/api/food-calendar",headers=h,params={"month":day[:7]}).json()["days"][day]==13


def test_copy_and_set_keep_the_original_nutrition_snapshot(client):
    h=new_user_headers();p=create_product(client,h)
    day=diary(client,h)["date"];yesterday=(date.fromisoformat(day)-timedelta(days=1)).isoformat()
    old=add_log(client,h,p,100,day=yesterday);create_product(client,h,220,20,8,16)
    saved=client.post("/api/meal-sets",headers=h,json={"name":"Старый завтрак","from_day":yesterday,"meal_type":"breakfast"})
    assert saved.status_code==200,saved.text
    assert saved.json()["kcal"]==110
    assert client.post("/api/food-logs/copy",headers=h,json={"from_day":yesterday,"meal_type":"breakfast"}).status_code==200
    assert client.post(f"/api/meal-sets/{saved.json()['id']}/log",headers=h,json={"meal_type":"lunch"}).status_code==200
    assert add_log(client,h,p,150,copy_from_log_id=old["id"])["kcal"]==165
    assert diary(client,h)["totals"]["kcal"]==385
    assert all(i["product"]["kcal"]==110 for i in diary(client,h)["items"])
    other=new_user_headers();op=create_product(client,other)
    assert client.post("/api/food-logs",headers=other,json={"product_id":op["id"],"amount_g":100,
        "meal_type":"breakfast","copy_from_log_id":old["id"]}).status_code==404


def test_off_missing_macros_are_not_zero_filled():
    from backend.core.off import parse
    payload={"status":1,"product":{"product_name":"Неполная этикетка","nutriments":{
        "energy-kcal_100g":350,"proteins_100g":10,"fat_100g":2}}}
    assert parse(payload) is None
    payload["product"]["nutriments"]["carbohydrates_100g"]=0
    assert parse(payload)["carbs_g"]==0


def test_retry_with_request_id_is_idempotent_and_isolated(client):
    h,other=new_user_headers(),new_user_headers();p=create_product(client,h);request=str(uuid4())
    a=add_log(client,h,p,100,client_request_id=request);b=add_log(client,h,p,100,client_request_id=request)
    assert a["id"]==b["id"] and b["xp_awarded"]==0
    assert len(diary(client,h)["items"])==1
    assert client.post("/api/food-logs",headers=h,json={"product_id":p["id"],"amount_g":150,
        "meal_type":"breakfast","client_request_id":request}).status_code==409
    assert add_log(client,other,create_product(client,other),100,client_request_id=request)["id"]!=a["id"]


def test_mismatching_counted_units_rejected_atomically(client):
    h=new_user_headers();p=create_product(client,h,piece_g=55,piece_name="шт")
    bad={"product_id":p["id"],"amount_g":1500,"unit":"шт","qty":2};good={**bad,"amount_g":110}
    assert client.post("/api/food-logs",headers=h,json={**bad,"meal_type":"breakfast"}).status_code==422
    assert client.post("/api/food-logs/batch",headers=h,json={"meal_type":"breakfast","items":[good,bad]}).status_code==422
    assert diary(client,h)["items"]==[]
    accepted=client.post("/api/food-logs",headers=h,json={**good,"meal_type":"breakfast"}).json()
    assert accepted["unit"]=="шт"
    assert client.patch(f"/api/food-logs/{accepted['id']}",headers=h,json={"amount_g":1500,"unit":"шт","qty":2}).status_code==422
    assert diary(client,h)["items"][0]["amount_g"]==110


def test_delete_by_request_id_removes_only_owned_entry(client):
    h,other=new_user_headers(),new_user_headers();p=create_product(client,h);request=str(uuid4())
    item=add_log(client,h,p,100,client_request_id=request)
    assert item["client_request_id"]==request and diary(client,h)["items"][0]["client_request_id"]==request
    path=f"/api/food-logs/by-request/{request}"
    assert client.delete(path,headers=other).status_code==200 and len(diary(client,h)["items"])==1
    assert client.delete(path,headers=h).status_code==200
    assert client.delete(path,headers=h).status_code==200 and not diary(client,h)["items"]


def test_ai_draft_rejects_missing_or_invalid_macros_instead_of_fabricating():
    from backend.api.ai import build_draft
    base={"catalog_id":None,"name":"Неполная оценка","grams":100,"kcal_100g":400,"protein_100g":10,"fat_100g":5}
    r=build_draft({"items":[base,{**base,"carbs_100g":float("nan")},{**base,"carbs_100g":99},
        {**base,"name":"Полная оценка","carbs_100g":0}]},{})
    assert len(r["items"])==1 and r["items"][0]["carbs_100g"]==0 and r["note"]


def test_legacy_backfill_captures_current_values_only_once(client):
    from backend.database.db import SessionLocal,init_db
    from backend.database.models import FoodLog
    h=new_user_headers();p=create_product(client,h);item=add_log(client,h,p,100)
    async def lose_snapshot():
        async with SessionLocal() as s:
            log=await s.get(FoodLog,item["id"]);log.nutrition_snapshot=None;await s.commit()
        await init_db()
    client.portal.call(lose_snapshot);create_product(client,h,220,20,8,16);client.portal.call(init_db)
    assert diary(client,h)["items"][0]["kcal"]==110


def test_overlong_set_is_not_silently_truncated(client):
    h=new_user_headers();p=create_product(client,h);item={"product_id":p["id"],"amount_g":10}
    assert client.post("/api/food-logs/batch",headers=h,json={"items":[item]*30,"meal_type":"breakfast"}).status_code==200
    add_log(client,h,p,1);day=diary(client,h)["date"]
    r=client.post("/api/meal-sets",headers=h,json={"name":"Слишком много","meal_type":"breakfast","from_day":day})
    assert r.status_code==422 and client.get("/api/meal-sets",headers=h).json()==[] and len(diary(client,h)["items"])==31


def test_calendar_distinguishes_zero_kcal_from_empty_day(client):
    h=new_user_headers();p=create_product(client,h,0,0,0,0);day=diary(client,h)["date"];path=f"/api/food-calendar?month={day[:7]}"
    assert client.get(path,headers=h).json()["days"]=={}
    item=add_log(client,h,p,330)
    assert item["kcal"]==0 and item["xp_awarded"]==0
    assert client.get(path,headers=h).json()["days"]=={day:0}


def test_cancelled_request_cannot_be_resurrected_by_late_post(client):
    h=new_user_headers();p=create_product(client,h);request=str(uuid4())
    path=f"/api/food-logs/by-request/{request}"
    body={"product_id":p["id"],"amount_g":100,"meal_type":"breakfast","client_request_id":request}
    assert client.delete(path,headers=h).status_code==200
    assert client.post("/api/food-logs",headers=h,json=body).status_code==410
    body["client_request_id"]=str(uuid4())
    row=client.post("/api/food-logs",headers=h,json=body).json()
    assert client.delete(f"/api/food-logs/{row['id']}",headers=h).status_code==200
    assert client.post("/api/food-logs",headers=h,json=body).status_code==410
    assert diary(client,h)["items"]==[]


def test_concurrent_retries_create_one_entry(client):
    h=new_user_headers();p=create_product(client,h);day=diary(client,h)["date"]
    body={"product_id":p["id"],"amount_g":100,"meal_type":"breakfast","day":day,"client_request_id":str(uuid4())}
    def send(_):return client.post("/api/food-logs",headers=h,json=body)
    with ThreadPoolExecutor(max_workers=4) as pool:calls=list(pool.map(send,range(4)))
    assert all(r.status_code==200 for r in calls),[r.text for r in calls]
    assert len({r.json()["id"] for r in calls})==1 and sum(r.json()["xp_awarded"] for r in calls)==10
    assert len(diary(client,h)["items"])==1


def test_concurrent_add_and_cancel_never_leaves_a_row_or_reward(client):
    h=new_user_headers();p=create_product(client,h);request=str(uuid4())
    path=f"/api/food-logs/by-request/{request}"
    body={"product_id":p["id"],"amount_g":100,"meal_type":"breakfast","client_request_id":request}
    with ThreadPoolExecutor(max_workers=2) as pool:
        a=pool.submit(client.post,"/api/food-logs",headers=h,json=body)
        b=pool.submit(client.delete,path,headers=h)
        assert a.result().status_code in (200,410)
        assert b.result().status_code==200
    assert diary(client,h)["items"]==[]
    uid = client.post("/api/auth", headers=h).json()["id"]
    from sqlalchemy import func, select
    from backend.database.db import SessionLocal
    from backend.database.models import User, XpEvent

    async def ledger():
        async with SessionLocal() as session:
            user = await session.get(User, uid)
            count = await session.scalar(select(func.count(XpEvent.id)).where(
                XpEvent.user_id == uid, XpEvent.event_type == "meal_logged"))
            return user.xp, count

    assert client.portal.call(ledger) == (0, 0)


def test_distinct_transactions_settle_meal_reward_after_predecessor_commit(client):
    """Two distinct requests must observe the committed predecessor before calculating XP."""
    import asyncio
    from sqlalchemy import func, select
    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import FoodLog, User, XpEvent
    from backend.database.rewards import settle_meal_xp

    h = new_user_headers()
    p = create_product(client, h, 100, 10, 4, 10)
    uid = client.post("/api/auth", headers=h).json()["id"]

    async def race(deleting=False):
        from backend.database import economy as economy_v2

        day = clock.today()
        async with SessionLocal() as first, SessionLocal() as second:
            ids = list(await first.scalars(select(FoodLog.id).where(FoodLog.user_id == uid))) if deleting else []
            if deleting:
                assert len(ids) == 2

            async def mutate(session, index):
                # Production food writers must take the owner lock before touching
                # FoodLog (FK key-share) or the review declaration trigger.
                await economy_v2.lock_owner(session, uid)
                if deleting:
                    await session.delete(await session.get(FoodLog, ids[index]))
                else:
                    session.add(FoodLog(user_id=uid, product_id=p["id"], amount_g=30,
                        meal_type="breakfast", logged_at=clock.local_start(day)+timedelta(hours=8),
                        client_request_id=str(uuid4())))
                await session.flush()
                await settle_meal_xp(session, uid, day, "breakfast", commit=False)

            await mutate(first, 0)
            pending = asyncio.create_task(mutate(second, 1))
            try:
                # The second request cannot mutate or calculate XP against
                # uncommitted predecessor state.
                await asyncio.wait({pending}, timeout=0.25)
                assert not pending.done()
            finally:
                await first.commit()
            await asyncio.wait_for(pending, timeout=5)
            await second.commit()
        async with SessionLocal() as session:
            count = await session.scalar(select(func.count(XpEvent.id)).where(
                XpEvent.user_id == uid, XpEvent.event_type == "meal_logged"))
            return (await session.get(User, uid)).xp, count

    assert client.portal.call(race) == (10, 1)
    # With each row independently worth XP, concurrent deletion must still revoke once.
    for row in diary(client,h)["items"]:
        assert client.patch(f"/api/food-logs/{row['id']}",headers=h,json={"amount_g":60}).status_code==200
    assert client.portal.call(race, True) == (0, 0)


def test_full_year_stats_distinguishes_zero_recorded_from_missing_day(client):
    h=new_user_headers();p=create_product(client,h,0,0,0,0)
    add_log(client,h,p,100)
    stats=client.get('/api/stats?days=366',headers=h).json()['days']
    assert len(stats)==366
    assert stats[-1]['kcal']==0 and stats[-1]['food_logged'] is True
    assert stats[-2]['kcal']==0 and stats[-2]['food_logged'] is False
    assert client.get('/api/stats?days=367',headers=h).status_code==422
