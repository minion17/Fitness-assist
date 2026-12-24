"""Synthetic account isolation checks via the actual API."""
import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

import pytest
from backend.core.telegram_auth import InitDataError, validate_init_data
from conftest import PROFILE, TOKEN, USER, make_init_data, new_user_headers


def signed(fields):
    fields = dict(fields)
    secret = hmac.new(b"WebAppData", TOKEN.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, "\n".join(f"{k}={v}" for k, v in sorted(fields.items())).encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


@pytest.mark.parametrize("auth_date,user", [
    ("not-a-number", USER), ("-1", USER), (str(int(time.time())+86400), USER),
    (str(int(time.time())), {"id": -12}), (str(int(time.time())), {"id": True}),
    (str(int(time.time())), {"id": 0}), (str(int(time.time())), {"id": "777"}),
    (str(int(time.time())), {"id":2**53}), (str(int(time.time())), []),
])
def test_signed_invalid_identity_or_time_fails_closed(auth_date, user):
    with pytest.raises(InitDataError):
        validate_init_data(signed({"auth_date":auth_date,"user":json.dumps(user)}), TOKEN)


def test_invalid_json_and_duplicate_signed_fields_rejected():
    data = make_init_data(USER)
    with pytest.raises(InitDataError):
        validate_init_data("user=bad&"+data, TOKEN)
    with pytest.raises(InitDataError):
        validate_init_data("hash="+("%D1%8F"*64), TOKEN)
    with pytest.raises(InitDataError):
        validate_init_data(signed({"auth_date":str(int(time.time())), "user":"{"}), TOKEN)


def test_auth_http_malformed_identity_returns_401_not_500(client):
    for value in (False,0,-1,"bad"):
        data=signed({"auth_date":str(int(time.time())), "user":json.dumps({"id":value})})
        r=client.post("/api/auth",headers={"Authorization":f"tma {data}"})
        assert r.status_code==401, r.text
        assert "no-store" in r.headers.get("cache-control","")


def test_authenticated_responses_cannot_reuse_http_cache_across_accounts(client, monkeypatch):
    from backend.api import account
    async def photo(uid):
        return f"photo-{uid}".encode()
    monkeypatch.setattr(account,"fetch_photo",photo)
    account._photos.clear()
    a,b=new_user_headers(),new_user_headers()
    photo_a=client.get("/api/me/photo",headers=a)
    photo_b=client.get("/api/me/photo",headers=b)
    assert photo_a.status_code==photo_b.status_code==200
    assert photo_a.content!=photo_b.content
    for result in (photo_a,photo_b,client.get("/api/settings",headers=a),client.get("/api/exercises",headers=b)):
        assert "no-store" in result.headers.get("cache-control","")
        assert "authorization" in result.headers.get("vary","").lower()
    assert "authorization" in client.get("/api/exercises").headers.get("vary","").lower()


def test_private_objects_are_never_visible_or_mutable_by_another_account(client,seeded):
    a,b=new_user_headers(),new_user_headers()
    aa=client.post("/api/auth",headers=a).json()["id"]
    assert client.put("/api/profile",headers=a,json=PROFILE).status_code==200
    assert client.get("/api/profile",headers=b).json() is None
    ex=client.post("/api/exercises",headers=a,json={"name":"Private security fixture"}).json()["id"]
    data={"name":"Private plan","days":[{"name":"Private day","exercises":[{"exercise_id":ex,"sets":2,"reps":"8","rest_seconds":60}]}]}
    program=client.post("/api/programs",headers=a,json=data).json()
    pid=program["id"];day=program["days"][0]["id"]
    assert ex not in [x["id"] for x in client.get("/api/exercises",headers=b).json()]
    assert client.get(f"/api/exercises/{ex}/alternatives",headers=b).status_code==404
    assert pid not in [x["id"] for x in client.get("/api/programs",headers=b).json()]
    assert client.put("/api/settings",headers=b,json={"program_id":pid}).status_code==404
    assert client.put(f"/api/programs/{pid}",headers=b,json=data).status_code==404
    assert client.post("/api/workout-logs",headers=b,json={"program_day_id":day}).status_code==404
    workout=client.post("/api/workout-logs",headers=a,json={"program_day_id":day}).json()["id"]
    payload={"exercise_id":ex,"set_number":1,"reps":8,"weight_kg":15}
    ws=client.post(f"/api/workout-logs/{workout}/sets",headers=a,json=payload).json()["id"]
    for method,path,body in [("GET",f"/api/workout-logs/{workout}",None),("POST",f"/api/workout-logs/{workout}/sets",payload),
        ("DELETE",f"/api/workout-logs/{workout}/sets/{ws}",None),("POST",f"/api/workout-logs/{workout}/sets/{ws}/effort",{"effort":"hard"}),
        ("POST",f"/api/workout-logs/{workout}/complete",{})]:
        r=client.request(method,path,headers=b,**({"json":body} if body is not None else {}))
        assert r.status_code==404,(path,r.text)
    assert client.get("/api/workout-logs",headers=b).json()==[]
    assert client.get("/api/exercises/last",headers=b,params={"ids":str(ex)}).json()=={}
    assert client.get(f"/api/coach/clients/{aa}",headers=b).status_code==404
    measure=client.put("/api/measurements",headers=a,json={"weight_kg":77}).json()
    mid=measure["id"] if isinstance(measure,dict) and "id" in measure else client.get("/api/measurements",headers=a).json()[0]["id"]
    assert client.get("/api/measurements",headers=b).json()==[]
    assert client.delete(f"/api/measurements/{mid}",headers=b).status_code==404
    product=client.post("/api/products",headers=a,json={"name":"Private food fixture","kcal":100,"protein_g":10,"fat_g":0,"carbs_g":15}).json()["id"]
    item=client.post("/api/food-logs",headers=a,json={"product_id":product,"amount_g":100,"meal_type":"lunch"}).json()["id"]
    assert client.post("/api/food-logs",headers=b,json={"product_id":product,"amount_g":100,"meal_type":"lunch"}).status_code==404
    assert client.delete(f"/api/food-logs/{item}",headers=b).status_code==404
    assert client.get("/api/food-logs",headers=b).json()["items"]==[]
    assert client.get("/api/food-logs",headers=a).json()["items"][0]["id"]==item
    assert client.put("/api/profile",headers=b,json=PROFILE).status_code==200
    product_b=client.post("/api/products",headers=b,json={"name":"Keep B","kcal":100,"protein_g":10,"fat_g":0,"carbs_g":15}).json()["id"]
    item_b=client.post("/api/food-logs",headers=b,json={"product_id":product_b,"amount_g":100,"meal_type":"lunch"}).json()["id"]
    assert client.delete("/api/account",headers=a).status_code==204
    assert client.get("/api/profile",headers=b).json() is not None
    assert client.get("/api/food-logs",headers=b).json()["items"][0]["id"]==item_b
    assert client.get("/api/profile",headers=a).json() is None
    assert client.get("/api/workout-logs",headers=a).json()==[]
    assert client.get("/api/measurements",headers=a).json()==[]
    assert client.get("/api/food-logs",headers=a).json()["items"]==[]
    assert pid not in [x["id"] for x in client.get("/api/programs",headers=a).json()]
    assert ex not in [x["id"] for x in client.get("/api/exercises",headers=a).json()]
