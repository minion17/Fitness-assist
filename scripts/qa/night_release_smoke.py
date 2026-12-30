"""Opt-in loopback-only HTTP smoke. Run against a NEW synthetic DEV_AUTH database.
Never point this at staging or production with real data. No external request.
"""
import copy
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlparse, quote
from urllib.request import Request, build_opener, ProxyHandler
from uuid import uuid4

BASE=os.environ.get("NEXTLY_SMOKE_URL","http://127.0.0.1:58123").rstrip("/")
u=urlparse(BASE)
if os.environ.get("NEXTLY_SMOKE_LOCAL")!="1" or u.scheme!="http" or u.hostname not in ("127.0.0.1","localhost") or u.username or u.password or u.path or u.query or u.fragment:
    raise SystemExit("Run only on a fresh synthetic loopback DEV_AUTH database")
opener=build_opener(ProxyHandler({}))
checks=[]
def request(method,path,uid=None,body=None,expected=200,html=False):
    headers={"X-Timezone":"UTC"}
    if uid is not None:
        assert -1000<=uid<0
        headers["Authorization"]=f"tma dev={uid}"
    raw=None
    if body is not None:
        raw=json.dumps(body).encode();headers["Content-Type"]="application/json"
    req=Request(BASE+path,data=raw,headers=headers,method=method)
    try:
        with opener.open(req,timeout=15) as r: code=r.status;content=r.read()
    except HTTPError as e:
        code=e.code;content=e.read()
    assert code==expected,(method,path,code,expected)
    checks.append(f"{method} {path.split('?')[0]} => {code}")
    return content.decode() if html else json.loads(content) if content else None

assert request("GET","/health")=={"status":"ok","database":"ok"}
page=request("GET","/",html=True)
assert "<html" in page.lower() and "type=\"module\"" in page
asset=re.search(r'src="(/assets/[^"]+\.js)"',page)
assert asset and len(request("GET",asset[1],html=True))>100
u1,u2=-981,-982
for uid in (u1,u2):
    pre=request("POST","/api/bootstrap",uid,{})
    assert pre["auth"]["settings"]["consent"] is False and pre["food_day"]["items"]==[] and pre["workout_logs"]==[]
    version=pre["auth"]["settings"]["documents_version"]
    assert version
    request("GET","/api/profile",uid,expected=403)
    request("POST","/api/consent",uid,{"health":True},expected=409)
    assert request("POST","/api/consent",uid,{"health":True,"ai":False,"documents_version":version,"terms":True,"main":True})["consent"]
    request("PUT","/api/profile",uid,{"sex":"male","birth_year":1998,"height_cm":182,"weight_kg":78,"activity":"moderate","goal":"maintenance"})
    assert request("GET","/api/subscription",uid)["checkout_available"] is False
    assert request("GET","/api/water",uid)["ml"]==0
assert request("POST","/api/bootstrap",u1,{})["auth"]["profile"]["weight_kg"]==78
day=datetime.now(timezone.utc).date().isoformat()
water={"delta_ml":250,"day":day,"client_request_id":str(uuid4())}
for _ in range(2):assert request("POST","/api/water",u1,water)["ml"]==250
assert request("GET","/api/water",u2)["ml"]==0
prod=request("GET","/api/products/search?q="+quote("творог 5%"),u1)
assert prod
entry={"product_id":prod[0]["id"],"amount_g":100,"meal_type":"breakfast","client_request_id":str(uuid4())}
for _ in range(2):request("POST","/api/food-logs",u1,entry)
assert len(request("GET","/api/food-logs",u1)["items"])==1
assert not request("GET","/api/food-logs",u2)["items"]
fixture=Path(__file__).resolve().parents[2]/"tests/fixtures/meal_recipe_mutations.json"
snapshot=json.loads(fixture.read_text())[1]
request("PUT","/api/meal-plan",u1,snapshot)
assert request("GET","/api/meal-plan",u1)["plan"]==snapshot["plan"]
bad=copy.deepcopy(snapshot);bad["plan"]["days"][0]["meals"][0]["minutes"]=1
request("PUT","/api/meal-plan",u1,bad,expected=422)
assert request("GET","/api/meal-plan",u1)["plan"]==snapshot["plan"]
assert request("GET","/api/meal-plan",u2) is None
request("PUT","/api/meal-plan/today/0",u1,{"completed":True})
count=len(request("GET","/api/food-logs",u1)["items"])
request("PUT","/api/meal-plan/today/0",u1,{"completed":True})
assert len(request("GET","/api/food-logs",u1)["items"])==count
workout={"title":"Synthetic QA workout","client_request_id":str(uuid4())}
w=request("POST","/api/workout-logs",u1,workout)
assert request("POST","/api/workout-logs",u1,workout)["id"]==w["id"]
ex=request("GET","/api/exercises?brief=true",u1)[0]
set_data={"exercise_id":ex["id"],"set_number":1,"reps":8,"weight_kg":0,"client_request_id":str(uuid4())}
for _ in range(2):request("POST",f"/api/workout-logs/{w['id']}/sets",u1,set_data)
assert len(request("GET",f"/api/workout-logs/{w['id']}",u1)["sets"])==1
request("GET",f"/api/workout-logs/{w['id']}",u2,expected=404)
request("POST",f"/api/workout-logs/{w['id']}/complete",u1,{})
assert request("GET","/api/workout-logs",u2)==[]
request("DELETE","/api/consent/health",u1,expected=204)
assert request("GET","/api/meal-plan",u1) is None
print(json.dumps({"status":"pass","http_requests":len(checks),"checks":checks},ensure_ascii=False))
