"""Jan 01 bakery/product expansion: real public catalog search and diary, no live data."""
import collections
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = ROOT / 'content/products/bakery_expansion_20270101.json'
MACROS = ('kcal', 'protein_g', 'fat_g', 'carbs_g')

@pytest.fixture(scope='session')
def bakery_catalog(client):
    from backend.database.db import SessionLocal
    from backend.seed.import_data import import_products
    async def seed():
        async with SessionLocal() as s:
            count = await import_products(s)
            await s.commit()
            return count
    return client.portal.call(seed)

# Realistic query forms, expected exact product and brand identity.
@pytest.mark.parametrize('query,expected,brand', [
    ('хотдог магнит свинины', 'Хот-дог с сосиской из мяса свинины на пшеничной булочке 180 г', 'Магнит'),
    ('френч дог магнит говядины', 'Френч-дог с сосиской из мяса говядины 160 г', 'Магнит'),
    ('круассан сливочный магнит', 'Круассан сливочный 85 г (Магнит)', None),
    ('круассан шоколад аютинский', 'Круассан с шоколадной начинкой 75 г (Магнит)', 'Аютинский Хлеб'),
    ('овсяный хлеб аютинский', 'Хлеб порционный овсяный нарезанный 300 г (Магнит)', 'Аютинский Хлеб'),
    ('бездрожжевой ржаной old town', 'Хлеб ржаной мультизлаковый с семенами цельнозерновой бездрожжевой 450 г (Магнит)', 'Old Town'),
    ('пирог мясо картошка домашний', 'Пирог домашний с мясом и картофелем (оценка, пресное тесто)', None),
    ('кутаб курицей картошка домашний', 'Кутаб домашний с курицей и картофелем (оценка)', None),
    ('постный овсяный хлеб без молока', 'Хлеб овсяный домашний постный без молока и дрожжей (оценка)', None),
    ('сникерс магнит', 'Шоколадный батончик Snickers 50,5 г (Магнит)', 'Snickers'),
    ('наполеон mirel', 'Торт Наполеон классический 550 г (Магнит)', 'Mirel'),
    ('муравейник mirel', 'Пирожное Муравейник 340 г (Магнит)', 'Mirel'),
    ('оладьи пятерочка кафе', 'Оладьи по-домашнему Пятёрочка Кафе 160 г', '5.Кафе'),
])
def test_bakery_search_intents(client, bakery_catalog, query, expected, brand):
    r=client.get('/api/products/search',params={'q':query})
    r.raise_for_status()
    assert (expected, brand) in [(p['name'], p.get('brand')) for p in r.json()[:3]], (query, r.json()[:3])

@pytest.mark.parametrize('query', ['кутаб пятерочка курицей картофелем', 'хот-бокс магнит', 'сникерс овсяный хлеб', 'наполеон сникерс'])
def test_bakery_no_unverified_or_cross_brand_matches(client, bakery_catalog, query):
    assert client.get('/api/products/search',params={'q':query}).json() == []

def test_bakery_sources_import_and_diary(client, bakery_catalog):
    from conftest import new_user_headers
    from backend.database.db import SessionLocal
    from backend.seed.import_data import import_products
    rows=json.loads(REFERENCE.read_text())
    assert len(rows)>=30
    seen={(r['name'],r.get('brand')) for p in (ROOT/'content/products').glob('*.json') if p!=REFERENCE and isinstance(d:=json.loads(p.read_text()),list) for r in d}
    ids={(r['name'],r.get('brand')) for r in rows}
    assert len(rows)==len(ids) and not ids&seen
    h=new_user_headers()
    offline=client.get('/api/products/local',headers=h); offline.raise_for_status()
    catalog={(p['name'],p.get('brand')):p for p in offline.json()}
    totals=collections.defaultdict(float)
    for r in rows:
        k=(r['name'],r.get('brand')); p=catalog[k]
        assert all(r[m]>=0 and p[m]==r[m] for m in MACROS)
        assert sum(r[m] for m in MACROS[1:])<=100
        assert not p['mine'] and p['piece_g']==r.get('piece_g')
        if r['source']=='Home recipe estimate':
            assert r['brand'] is None and 'оценка' in p['name']
            assert r['yield_g']>0 and r['yield_range_g'][0]<r['yield_g']<r['yield_range_g'][1]
            for m in MACROS:
                value=sum(i['grams']*i['nutrition_per_100g'][m]/100 for i in r['ingredients'])/r['yield_g']*100
                assert r[m]==pytest.approx(value,abs=0.51 if m=='kcal' else 0.051)
            assert p['piece_g'] is None
            assert p['nutrition_source']=={'kind':'home_estimate','kcal_range':r['estimated_kcal_range']}
        else:
            assert r['source_url'].startswith(('https://magnit.ru/product/','https://www.perekrestok.ru/product/'))
            assert r['source_date']=='2027-01-01' and r['source_basis_g']==100
            assert all(r[m]==r['source_nutrition'][m] for m in MACROS)
            assert r['source_pack_g']>0 and r['source_sku'] and r['source_retailer']
            assert p['nutrition_source']=={'kind':'retailer_label','retailer':r['source_retailer'],'url':r['source_url'],'pack_g':r['source_pack_g'],'checked_at':r['source_date']}
            assert abs(r['kcal']-(4*r['protein_g']+9*r['fat_g']+4*r['carbs_g']))<=max(15,.1*r['kcal'])
        # Every SKU/estimate must be findable in the real search by its precise title.
        found=client.get('/api/products/search',params={'q':f"{r.get('brand') or ''} {r['name']}".strip()});found.raise_for_status()
        assert any((hit['name'],hit.get('brand'))==k for hit in found.json()[:3]), k
        grams=r.get('piece_g') or 73;unit='шт' if r.get('piece_g') else 'г';qty=1 if unit=='шт' else grams
        result=client.post('/api/food-logs',headers=h,json={'product_id':p['id'],'amount_g':grams,'meal_type':'lunch','unit':unit,'qty':qty})
        result.raise_for_status()
        for m in MACROS:
            value=grams*r[m]/100; totals[m]+=value
            assert result.json()[m]==pytest.approx(value,abs=.0001),(k,m)
    diary=client.get('/api/food-logs',headers=h);diary.raise_for_status()
    assert len(diary.json()['items'])==len(rows)
    for m in MACROS: assert diary.json()['totals'][m]==pytest.approx(totals[m],abs=.1)
    async def repeat():
        async with SessionLocal() as s:
            count=await import_products(s);await s.commit();return count
    assert client.portal.call(repeat)==0

@pytest.mark.parametrize('query,expected', [
    ('домашний пирог','Пирог домашний'),('хлеб постный','Хлеб овсяный домашний постный'),
    ('хот-дог','Хот-дог с сосиской из мяса свинины'),('круассан','Круассан сливочный 85 г'),
    ('Наполеон','Торт Наполеон классический 550 г'),('Муравейник','Пирожное Муравейник'),('Сникерс','Шоколадный батончик Snickers'),
])
def test_bakery_broad_queries(client,bakery_catalog,query,expected):
    response=client.get('/api/products/search',params={'q':query});response.raise_for_status()
    assert any(expected in p['name'] for p in response.json()),(query,response.json())

@pytest.mark.parametrize('query,expected,brand',[
    ('лаваш армянский лавина магнит','Лаваш армянский тонкий 300 г (Магнит)','ХК Лавина'),
    ('хлеб дарницкий постный краснодарский','Хлеб Дарницкий ржано-пшеничный нарезанный 580 г (Магнит, постный состав)','Краснодарский'),
    ('сосиска в тесте магнит','Сосиска в тесте 100 г','Магнит'),
    ('самса магнит мясная','Пирожок печёный Самса с мясной начинкой 100 г','Магнит'),
    ('улитка корицей магнит','Улитка с корицей 80 г','Магнит'),
    ('пирог курица картошка грибы магнит','Пирог с начинкой из мяса птицы (курицы), картофеля и грибов 300 г','Магнит'),
    ('плов курицей магнит','Плов с курицей 500 г (Магнит)','М Кухня'),
    ('круассан 7дейс ваниль','Круассан с кремом Ваниль 65 г (Магнит)','7 Days'),
])
def test_bakery_second_batch_priorities(client,bakery_catalog,query,expected,brand):
    response=client.get('/api/products/search',params={'q':query});response.raise_for_status()
    assert (expected,brand) in [(p['name'],p.get('brand')) for p in response.json()[:3]],(query,response.json()[:3])

def test_bakery_provenance_never_attached_to_private_changed_or_unverified_rows():
    from types import SimpleNamespace
    from backend.api.quick_food import product_out
    source=next(r for r in json.loads(REFERENCE.read_text()) if r.get('source_sku')=='1000347768')
    base=dict(id=42,owner_user_id=None,name=source['name'],brand=source['brand'],category=source['category'],**{m:source[m] for m in MACROS},
              ml_g=None,tbsp_g=None,portion_g=None,portion_name=None,piece_g=180,piece_name='шт',barcode=None,unverified=False)
    assert product_out(SimpleNamespace(**base))['nutrition_source']['kind']=='retailer_label'
    for changes in ({'owner_user_id':3},{'kcal':300},{'category':'Мои продукты'},{'unverified':True}):
        assert 'nutrition_source' not in product_out(SimpleNamespace(**(base|changes)))
