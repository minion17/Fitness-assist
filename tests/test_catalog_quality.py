"""Catalog search acceptance cases from the nutrition audit; no external API or user records."""
import json
import re
from pathlib import Path

import pytest

SOURCE = Path(__file__).resolve().parents[1] / "content" / "products"


@pytest.fixture(scope="session")
def catalog(client):
    from backend.database.db import SessionLocal
    from backend.seed.import_data import import_products

    async def seed():
        async with SessionLocal() as s:
            count = await import_products(s)
            await s.commit()
            return count
    return client.portal.call(seed)


# Expected result is the intended food/state/brand in first three results, not just any non-empty list.
CASES = """
гречка сухая|гречк.*сух
гречка варёная|гречк.*вар
гречка отварная|гречк.*вар
гречка.|гречк
перловка сухая|перловк.*сух
перловка вареная|перловк.*вар
макароны варёные|макарон.*вар
макароны сухие|макарон.*сух
паста варёная|макарон.*вар
макароны цельнозерновые сухие|макарон.*цельнозернов.*сух
макароны цельнозерновые вареные|макарон.*цельнозернов.*вар
макароны кукурузные сухие|макарон.*кукуруз.*сух
макароны кукурузные варёные|макарон.*кукуруз.*вар
рис сухой бурый|рис.*бур.*сух
рис вареный бурый|рис.*бур.*вар
рис длиннозерный сухой|рис.*длиннозерн.*сух
рис длиннозерный вареный|рис.*длиннозерн.*вар
рис пропаренный сухой|рис.*пропар.*сух
рис пропаренный вареный|рис.*пропар.*вар
рис дикий сухой|рис.*дикий.*сух
рис дикий варёный|рис.*дикий.*вар
киноа сухая|киноа.*сух
киноа варёная|киноа.*вар
булгур сухой|булгур.*сух
булгур отварной|булгур.*вар
кускус сухой|кускус.*сух
кус-кус варёный|кускус.*вар
пшено сухое|пшено.*сух
пшено вареное|пшено.*вар
амарант сухой|амарант.*сух
амарант варёный|амарант.*вар
полба сухая|полба.*сух
полба варёная|полба.*вар
фунчоза сухая|фунчоз.*сух
нут сухой|нут.*сух
нут отварной|нут.*вар
нут консервированный|нут.*консерв
нут консервированный без жидкости|нут.*консерв.*без жидкости
чечевица сухая|чечевиц.*сух
чечевица красная сухая|чечевиц.*красн.*сух
чечевица вареная|чечевиц.*вар
фасоль черная сухая|фасоль.*черн.*сух
фасоль чёрная варёная|фасоль.*черн.*вар
фасоль красная сухая|фасоль.*красн.*сух
фасоль красная вареная|фасоль.*красн.*вар
фасоль красная консервированная|фасоль.*красн.*консерв
маш сухой|маш.*сух
маш варёный|маш.*вар
маш пророщенный|маш.*пророщ
соевые бобы сухие|соев.*боб.*сух
соевые бобы варёные|соев.*боб.*вар
эдамаме замороженные|эдамаме.*заморож
эдамаме приготовленные|эдамаме.*приготов
тофу твердый|тофу.*тверд
тофу мягкий|тофу.*мягк
тофу жареный|тофу.*жарен
сосиски куриные|сосиск.*курин
сосиски индейка|сосиск.*индей
сосиски свиные|сосиск.*свин
сосиски говяжьи|сосиск.*говяж
колбаса ливерная|колбас.*ливер
салями свиная|салями.*свин
салями индейка|салями.*индей
колбаски копчёные|колбаск.*копч
попкорн карамельный|попкорн.*карамель
попкорн без масла|попкорн.*без масла
попкорн с маслом|попкорн.*с маслом
чипсы барбекю|чипс.*барбекю
чипсы сметана лук|чипс.*сметан.*лук
чипсы картофельные без соли|чипс.*картоф.*без соли
чипсы кукурузные|чипс.*кукуруз
хлебцы рисовые без соли|хлебц.*рисов.*без соли
heinz|heinz
хайнц кетчуп|кетчуп.*heinz
heinz фасоль|фасоль.*heinz
activia|activia
активия клубника|клубнич.*activia
activia без добавленного сахара|без добавленного сахара.*activia
активиа кефир|кефир.*activia
alpro|alpro
альпро овсяный|овсян.*alpro
алпро миндальный|миндаль.*alpro
alpro соевый|соев.*alpro
alpro без сахара|без сахара.*alpro
pepsi|pepsi
«пепси!»|pepsi
пепси zero|pepsi max
pepsi max|pepsi max
coca-cola zero|coca-cola zero
кола без сахара|кола.*без сахара|coca-cola zero
кола|кола|cola
cola zero|кола.*zero|coca-cola zero
коллаген|коллаген.*maxler
collagen|коллаген.*maxler
креатин|креатин.*atp
creatine|креатин.*atp
макслер протеин|протеин.*maxler
bombbar|bombbar
яйца|яйц
молоко 2,5%|молоко.*2[.,]5%
молоко 2.5%|молоко.*2[.,]5%
картошка|картофел
гричка|греч
кифир|кефир
rice|рис
"""


@pytest.mark.parametrize("query, expected", [line.split("|", 1) for line in CASES.strip().splitlines()])
def test_catalog_search_intent(client, catalog, query, expected):
    resp = client.get("/api/products/search", params={"q": query})
    resp.raise_for_status()
    rows = resp.json()[:3]
    assert any(re.search(expected, f"{p['name']} {p['brand'] or ''}".lower().replace('ё','е')) for p in rows), (query, expected, rows)


@pytest.mark.parametrize("query", ["ъъънеизвестный", "креатин огурец", "pepsi колбаса", "несуществующий brandx123", "рис шоколад батончик"])
def test_negative_search(client, catalog, query):
    assert client.get("/api/products/search", params={"q": query}).json() == []


@pytest.mark.parametrize("query", ["кола", "cola", "пепси", "pepsi"])
def test_no_sausage_for_cola(client, catalog, query):
    rows = client.get("/api/products/search", params={"q": query}).json()
    assert rows and not any("колбас" in p["name"].lower() for p in rows)


def test_curated_rows_are_traceable_available_offline_and_idempotent(client, catalog):
    from conftest import new_user_headers
    from backend.database.db import SessionLocal
    from backend.seed.import_data import import_products
    records = [r for f in ("sr28_expansion.json", "label_expansion_20261224.json")
               for r in json.loads((SOURCE / f).read_text())]
    assert len(records) == 109
    assert len({(r["name"], r["brand"]) for r in records}) == 109
    assert len({r["source_id"] for r in records if r["source"] == "USDA SR28"}) == 96
    response = client.get("/api/products/local", headers=new_user_headers())
    response.raise_for_status()
    cached = {(p["name"], p["brand"]): p for p in response.json()}
    for record in records:
        assert record["source_url"].startswith("https://")
        if record.get("source_basis_ml"):
            assert record["ml_g"] == 1 and record["density_approximate"]
        else:
            assert record["source_basis_g"] > 0
        macros = ("kcal", "protein_g", "fat_g", "carbs_g")
        basis = record.get("source_basis_ml") or record["source_basis_g"]
        assert all(abs(record[k] - record["source_nutrition"][k]*100/basis) <= .005001 for k in macros)
        p = cached[(record["name"], record["brand"])]
        assert all(p[k] == record[k] for k in macros), (p, record)
        assert not p["mine"]
        if record.get("source_basis_ml"):
            assert p["nutrition_basis_ml"] == 100 and p["density_approximate"]
        if record.get("category") == "Спортивное питание":
            assert p["ml_g"] is None
    async def again():
        async with SessionLocal() as s:
            added = await import_products(s)
            await s.commit()
            return added
    assert client.portal.call(again) == 0


def test_offline_terms_match_server():
    from backend.core.search import IDENTITY_GROUPS, SYNONYMS, ENGLISH, ENDINGS
    terms = json.loads((SOURCE.parents[1] / "frontend/src/catalogSearchTerms.json").read_text())
    assert terms == dict(identity=[list(g) for g in IDENTITY_GROUPS], synonyms=SYNONYMS,
                         english=ENGLISH, endings=list(ENDINGS))


def test_label_basis_requires_exact_public_product_identity():
    from types import SimpleNamespace
    from backend.api.quick_food import curated_offline_records, product_out
    reference = next(r for r in curated_offline_records().values() if r.get("source_basis_ml"))
    fields = dict(id=1, **{k: reference[k] for k in ("name", "brand", "category", "kcal", "protein_g", "fat_g", "carbs_g", "ml_g")},
                  portion_g=None, portion_name=None, piece_g=None, piece_name=None, tbsp_g=None, barcode=None,
                  unverified=False, owner_user_id=None)
    assert product_out(SimpleNamespace(**fields))["nutrition_basis_ml"] == 100
    for changes in ({"owner_user_id": 25}, {"category": "Другие"}, {"kcal": 999}, {"name": "Похожий продукт"}):
        p = product_out(SimpleNamespace(**(fields | changes)))
        assert "nutrition_basis_ml" not in p and "density_approximate" not in p

@pytest.mark.parametrize("query, name, english", [
    ("креатин", "Креатин личный", "creatine"),
    ("коллаген", "Коллаген личный", "collagen"),
])
def test_supplement_search_keeps_only_callers_private_product(client, catalog, query, name, english):
    from conftest import new_user_headers
    a, b = new_user_headers(), new_user_headers()
    made = client.post("/api/products", headers=a, json={
        "name": name, "kcal": 23, "protein_g": 1, "fat_g": 2, "carbs_g": 0.25,
    })
    made.raise_for_status()
    pid = made.json()["id"]
    for word in (query, english):
        for headers in (a, b, {}):
            response = client.get("/api/products/search", headers=headers, params={"q": word})
            response.raise_for_status()
            rows = response.json()
            assert (pid in {row["id"] for row in rows}) == (headers is a)
            assert all(row["category"] == "Спортивное питание" or row["id"] == pid for row in rows)
