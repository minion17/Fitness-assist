"""Synthetic public catalog acceptance, never derived from live user logs."""
from __future__ import annotations

import collections
import json
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = ROOT / "content/products/label_expansion_20261227_batch2.json"
MACROS = ("kcal", "protein_g", "fat_g", "carbs_g")

@pytest.fixture(scope="session")
def catalog_only(client):
    from backend.database.db import SessionLocal
    from backend.seed.import_data import import_products
    async def seed():
        async with SessionLocal() as s:
            count = await import_products(s)
            await s.commit()
            return count
    return client.portal.call(seed)

def norm(s):
    return s.lower().replace("ё", "е")

def identity(row):
    return row["name"], row.get("brand")

# Additional realistic spellings, word order, short forms and negative requests.
# These fixtures describe search intent, not recommendations or usage statistics.
INTENTS = [
    ("черкашин яичная ливерная", "ливерная яичная", "черкашин"),
    ("дымов сосиски с сыром", "сосиски с сыром", "дымов"),
    ("dymov баварские", "баварские", "дымов"),
    ("вкуспольза ветчина фермерская", "фермерская", "вкус & польза"),
    ("вкус польза тефтели индейка", "тефтели", "вкус & польза"),
    ("барилла спагетти протеиновые", "протеиновые", "barilla"),
    ("barilla fusilli", "fusilli", "barilla"),
    ("агро альянс гречка сухая", "гречка экстра", "агро-альянс"),
    ("агроальянс рис кубанский", "рис кубанский", "агро-альянс"),
    ("mistral басмати", "басмати gold", "мистраль"),
    ("мистраль булгур по турецки", "по-турецки", "мистраль"),
    ("магнит слойка ветчина сыр", "слойка с ветчиной", ""),
    ("магнит булочка к обеду", "булочка к обеду", ""),
    ("proteinrex матча персик", "матча-персик", "proteinrex"),
    ("фит кит шоколад карамель", "шоколад-карамель", "fit kit"),
]
NEGATIVES = ["barilla вареные", "дымов протеин", "фит кит сосиски", "агроальянс колбаса"]

def request_result(client, query):
    resp=client.get("/api/products/search", params={"q": query})
    resp.raise_for_status()
    return resp.json()

def test_night_catalog_acceptance(client, catalog_only):
    reference=json.loads(REFERENCE.read_text())
    cases=[]
    for r in reference:
        # Exact SKU lookup: all 28 new records must be findable, not simply present.
        query=f"{r['brand'] or ''} {r['name']}".strip()
        cases.append(("sku",query,lambda hit,r=r: identity(hit)==identity(r)))
    for q,name,brand in INTENTS:
        cases.append(("intent",q,lambda hit,n=name,b=brand: n in norm(hit["name"]) and b in norm(hit.get("brand") or "")))
    cases += [("negative",q,None) for q in NEGATIVES]
    stats=collections.Counter()
    failed=[]
    evidence=[]
    for group,query,matcher in cases:
        rows=request_result(client,query)
        if matcher is None:
            status="correct_empty" if not rows else "false_positive"
        else:
            status="top3" if any(matcher(r) for r in rows[:3]) else "found_below_top3" if any(matcher(r) for r in rows) else "wrong" if rows else "empty"
        stats[status]+=1
        data={"group":group,"query":query,"status":status,"top3":[identity(r) for r in rows[:3]]}
        evidence.append(data)
        if status not in {"top3","correct_empty"}: failed.append(data)
    print("BATCH2_AUDIT_STATS", json.dumps(stats,ensure_ascii=False))
    for row in evidence: print("BATCH2_AUDIT_CASE", json.dumps(row,ensure_ascii=False))
    assert not failed, failed

def test_night_catalog_seed_integrity_and_offline(client, catalog_only):
    from conftest import new_user_headers
    from backend.database.db import SessionLocal
    from backend.seed.import_data import import_products
    records=json.loads(REFERENCE.read_text())
    previous=[r for p in (ROOT/"content/products").glob("*.json")
              if p!=REFERENCE and isinstance(d:=json.loads(p.read_text()),list) for r in d]
    keys={identity(r) for r in previous}
    assert len(records)==len({identity(r) for r in records})
    assert not keys & {identity(r) for r in records}
    response=client.get("/api/products/local",headers=new_user_headers())
    response.raise_for_status()
    by_id={identity(r):r for r in response.json()}
    for record in records:
        assert record["source_url"].startswith("https://")
        assert record["source_date"]=="2026-12-27" and record["source_basis_g"]==100
        assert all(record[m]==record["source_nutrition"][m] and record[m]>=0 for m in MACROS)
        assert sum(record[m] for m in MACROS[1:])<=100
        p=by_id[identity(record)]
        assert all(p[m]==record[m] for m in MACROS)
        assert not p["mine"]
        assert p["piece_g"]==record.get("piece_g")
        assert p["ml_g"] is None
        # A true piece, not an entire multi-piece sausage/grain package.
        if record.get("source_pack_g"): assert not p["piece_g"]
    async def repeat():
        async with SessionLocal() as session:
            count=await import_products(session)
            await session.commit()
            return count
    assert client.portal.call(repeat)==0

def test_every_added_product_logs_correctly_in_grams_or_pieces(client, catalog_only):
    """Exercise all 28 entries through the actual diary, with one synthetic user."""
    from conftest import new_user_headers
    h=new_user_headers()
    records=json.loads(REFERENCE.read_text())
    cached=client.get("/api/products/local",headers=h)
    cached.raise_for_status()
    by_id={identity(r):r for r in cached.json()}
    expected=collections.defaultdict(float)
    for record in records:
        p=by_id[identity(record)]
        # single-unit foods can be logged by count; packages of sausages or
        # dry grains are deliberately logged by grams, not whole pack.
        grams=record.get("piece_g") or 73
        unit="шт" if record.get("piece_g") else "г"
        qty=1 if unit=="шт" else grams
        response=client.post("/api/food-logs",headers=h,json={
            "product_id":p["id"],"amount_g":grams,"meal_type":"lunch","unit":unit,"qty":qty,
        })
        response.raise_for_status()
        log=response.json()
        for macro in MACROS:
            expected[macro]+=grams*record[macro]/100
            assert log[macro]==pytest.approx(grams*record[macro]/100,abs=.0001),(record["name"],macro,log)
    diary=client.get("/api/food-logs",headers=h)
    diary.raise_for_status()
    assert len(diary.json()["items"])==len(records)
    for macro in MACROS:
        assert diary.json()["totals"][macro]==pytest.approx(expected[macro],abs=.1)
