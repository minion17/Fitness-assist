"""Deterministic expectations for the supported search -> portion -> diary path."""
import pytest
from sqlalchemy import select
from tests.conftest import new_user_headers


@pytest.fixture(scope='module')
def foods(client):
    from backend.database.db import SessionLocal
    from backend.database.models import Product
    import json
    from pathlib import Path
    rows=json.loads((Path(__file__).parent/'fixtures/food_journey.json').read_text())
    async def insert():
        async with SessionLocal() as s:
            for row in rows:
                if not await s.scalar(select(Product.id).where(Product.name==row['name'])):s.add(Product(**row))
            await s.commit()
            return {p.name:p.id for p in await s.scalars(select(Product).where(Product.name.in_([r['name'] for r in rows])))}
    return client.portal.call(insert)


@pytest.mark.parametrize('query,expected,excluded',[
    ('  молоко  qa  2,5%  ','Молоко QA 2.5%','Молоко QA 3.2%'),
    ('молоко qa 3.2','Молоко QA 3.2%','Молоко QA 2.5%'),
    ('рис qa сухой','Рис QA сухой','Рис QA отварной'),
    ('рис qa готовый','Рис QA отварной','Рис QA сухой'),
    ('грудка qa сырая','Грудка куриная QA охлажденная','Грудка куриная QA отварная'),
    ('грудка qa готовая','Грудка куриная QA отварная','Грудка куриная QA охлажденная'),
    ('фасоль qa в томатном соусе','Фасоль QA в томатном соусе',None),
    ('мед qa','Мёд QA',None),
    ('йогурт qa activia','Йогурт QA Активиа',None),
    ('йогурт qa активиа','Йогурт QA Активиа',None),
])
def test_controlled_search(client,foods,query,expected,excluded):
    response=client.get('/api/products/search',params={'q':query,'quiet':True})
    assert response.status_code==200
    rows=response.json();names=[p['name'] for p in rows]
    assert expected in names[:3],names
    if excluded:assert excluded not in names,names


def test_missing_product_is_not_silently_substituted(client,foods):
    assert client.get('/api/products/search',params={'q':'несуществующийтовар937654','quiet':True}).json()==[]


def test_full_diary_lifecycle_and_user_isolation(client,foods):
    headers=new_user_headers();pid=foods['Фасоль QA в томатном соусе']
    result=client.post('/api/food-logs',headers=headers,json={'product_id':pid,'amount_g':150,'meal_type':'lunch'})
    assert result.status_code==200
    row=result.json();assert row['kcal']==140
    assert (row['protein_g'],row['fat_g'],row['carbs_g'])==(7.7,.6,24)
    assert client.get('/api/food-logs',headers=new_user_headers()).json()['items']==[]
    reopened=client.get('/api/food-logs',headers=headers).json();assert [r['id'] for r in reopened['items']]==[row['id']]
    changed=client.patch(f"/api/food-logs/{row['id']}",headers=headers,json={'amount_g':200}).json()
    assert (changed['kcal'],changed['protein_g'],changed['fat_g'],changed['carbs_g'])==(186,10.2,.8,32)
    assert client.get('/api/food-logs',headers=headers).json()['totals']=={'kcal':186,'protein_g':10.2,'fat_g':.8,'carbs_g':32}
    assert client.delete(f"/api/food-logs/{row['id']}",headers=headers).status_code==200
    assert client.get('/api/food-logs',headers=headers).json()['items']==[]


def test_totals_round_once_after_summing_source_values(client,foods):
    headers=new_user_headers()
    for _ in range(2):
        assert client.post('/api/food-logs',headers=headers,json={'product_id':foods['Контроль округления QA'],'amount_g':1,'meal_type':'lunch'}).status_code==200
    assert client.get('/api/food-logs',headers=headers).json()['totals']=={'kcal':1,'protein_g':.1,'fat_g':.1,'carbs_g':.1}


def test_half_up_rounding_matches_the_portion_preview(client,foods):
    response=client.post('/api/food-logs',headers=new_user_headers(),json={'product_id':foods['Рис QA отварной'],'amount_g':150,'meal_type':'lunch'})
    assert response.status_code==200
    result=response.json()
    assert (result['kcal'],result['protein_g'],result['fat_g'],result['carbs_g'])==(195,4.1,.5,42)


@pytest.mark.parametrize('unit,qty,grams',[('мл',200,206),('стакан',1,257.5),('г',150,150)])
def test_explicit_density_and_supported_units(client,foods,unit,qty,grams):
    r=client.post('/api/food-logs',headers=new_user_headers(),json={'product_id':foods['Молоко QA 2.5%'],'amount_g':grams,'unit':unit,'qty':qty,'meal_type':'breakfast'})
    assert r.status_code==200,r.text
    assert r.json()['amount_g']==grams


@pytest.mark.parametrize('body',[
    {'amount_g':200,'unit':'мл','qty':200},
    {'amount_g':150,'unit':'шт','qty':2},
    {'amount_g':100,'unit':'ложка выдуманная','qty':1},
    {'amount_g':100,'unit':'мл'},
    {'amount_g':100,'qty':2},
])
def test_invalid_or_unconvertible_units_are_not_silently_saved(client,foods,body):
    headers=new_user_headers()
    response=client.post('/api/food-logs',headers=headers,json={'product_id':foods['Молоко QA 3.2%'],'meal_type':'lunch',**body})
    assert response.status_code==422,response.text
    assert client.get('/api/food-logs',headers=headers).json()['items']==[]


def test_edit_units_validates_before_mutation(client,foods):
    headers=new_user_headers();r=client.post('/api/food-logs',headers=headers,json={'product_id':foods['Батончик QA'],'amount_g':80,'unit':'шт','qty':2,'meal_type':'snack'}).json()
    assert client.patch(f"/api/food-logs/{r['id']}",headers=headers,json={'amount_g':120,'unit':'шт','qty':2}).status_code==422
    assert client.get('/api/food-logs',headers=headers).json()['items'][0]['amount_g']==80
    assert client.patch(f"/api/food-logs/{r['id']}",headers=headers,json={'amount_g':120,'unit':'шт','qty':3}).status_code==200


def test_missing_density_is_not_inferred_from_the_product_name(client,foods):
    rows=client.get('/api/products/search',params={'q':'Молоко QA 3.2%'}).json()
    milk=next(p for p in rows if p['id']==foods['Молоко QA 3.2%'])
    assert milk['ml_g'] is None
    assert milk['tbsp_g'] is None


def test_known_barcode_preserves_product_identity(client,foods):
    response=client.get('/api/products/barcode/2000000999996',headers=new_user_headers())
    assert response.status_code==200
    assert response.json()['id']==foods['Батончик QA']


@pytest.mark.parametrize('unit,qty,grams',[('шт',1.5,60),('порция',1.5,120)])
def test_piece_and_portion_are_distinct_supported_quantities(client,foods,unit,qty,grams):
    result=client.post('/api/food-logs',headers=new_user_headers(),json={'product_id':foods['Батончик QA'],'amount_g':grams,'unit':unit,'qty':qty,'meal_type':'lunch'})
    assert result.status_code==200
    assert result.json()['kcal']==round(400*grams/100)


def test_rounded_spoon_conversion_matches_the_product_response(client,foods):
    milk=next(p for p in client.get('/api/products/search',params={'q':'Молоко QA 2.5%'}).json() if p['id']==foods['Молоко QA 2.5%'])
    result=client.post('/api/food-logs',headers=new_user_headers(),json={'product_id':milk['id'],'amount_g':round(milk['tbsp_g']*3,1),'unit':'ст. л.','qty':3,'meal_type':'breakfast'})
    assert result.status_code==200,result.text


def test_unknown_nutrient_is_not_the_same_as_explicit_zero(client):
    body={'name':'Контроль неполных нутриентов','kcal':50,'protein_g':None,'fat_g':0,'carbs_g':12}
    headers=new_user_headers()
    assert client.post('/api/products',headers=headers,json=body).status_code==422
    body['protein_g']=0
    saved=client.post('/api/products',headers=headers,json=body)
    assert saved.status_code==200 and saved.json()['protein_g']==0


@pytest.mark.parametrize('missing',['proteins_100g','fat_100g','carbohydrates_100g'])
def test_barcode_source_missing_macro_is_not_saved_as_zero(missing):
    from backend.core.off import parse
    nutrients={'energy-kcal_100g':50,'proteins_100g':0,'fat_100g':0,'carbohydrates_100g':12}
    nutrients.pop(missing)
    assert parse({'status':1,'product':{'product_name':'Неполная карточка','nutriments':nutrients}}) is None


def test_barcode_source_explicit_zero_is_preserved():
    from backend.core.off import parse
    result=parse({'status':1,'product':{'product_name':'Проверяемая карточка','nutriments':{'energy-kcal_100g':50,'proteins_100g':0,'fat_100g':0,'carbohydrates_100g':12}}})
    assert result is not None and result['protein_g']==0


def test_fat_absent_from_catalogue_is_not_replaced_by_another_fat(client,foods):
    assert client.get('/api/products/search',params={'q':'молоко qa 0%','quiet':True}).json()==[]


def test_exact_name_precedes_a_longer_similar_product_in_history(client,foods):
    headers=new_user_headers()
    other=client.post('/api/products',headers=headers,json={'name':'Мёд QA цветочный более длинное название','kcal':300,'protein_g':0,'fat_g':0,'carbs_g':75}).json()
    client.post('/api/food-logs',headers=headers,json={'product_id':other['id'],'amount_g':10,'meal_type':'breakfast'})
    rows=client.get('/api/products/search',headers=headers,params={'q':'Мёд QA','quiet':True}).json()
    assert rows[0]['id']==foods['Мёд QA']


@pytest.mark.parametrize('value',[0,-1,'',None,5001,'NaN','Infinity'])
def test_invalid_amount_does_not_create_a_record(client,foods,value):
    headers=new_user_headers()
    assert client.post('/api/food-logs',headers=headers,json={'product_id':foods['Батончик QA'],'amount_g':value,'meal_type':'lunch'}).status_code==422
    assert client.get('/api/food-logs',headers=headers).json()['items']==[]
