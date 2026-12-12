from backend.core.off import parse


def sample(**values):
    n = {'energy-kcal_100g':50, 'proteins_100g':0, 'fat_100g':0, 'carbohydrates_100g':12.5}
    n.update(values)
    return {'status':1,'product':{'product_name_ru':'Тестовый сок','nutriments':n}}


def test_missing_macronutrient_is_not_invented_zero():
    for key in ['proteins_100g','fat_100g','carbohydrates_100g']:
        value = sample();del value['product']['nutriments'][key]
        assert parse(value) is None


def test_explicit_zero_is_preserved():
    value = parse(sample())
    assert value['protein_g'] == value['fat_g'] == 0


def test_invalid_barcode_does_not_query_external_database(client, monkeypatch):
    from backend.core import off
    from conftest import new_user_headers
    called = []
    async def fetch(code):called.append(code);return None
    monkeypatch.setattr(off,'fetch',fetch)
    response = client.get('/api/products/barcode/4602433005668',headers=new_user_headers())
    assert response.status_code == 422
    assert called == []
