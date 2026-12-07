import json
from pathlib import Path
from urllib.parse import urlsplit

import pytest

CATALOG = Path(__file__).resolve().parents[1] / 'content/products/products.json'
PRODUCTS = [p for p in json.loads(CATALOG.read_text()) if p.get('source_checked_at') == '2026-12-07']


def test_sports_products_have_traceable_per_100g_nutrition():
    assert len(PRODUCTS) == 268
    assert len({(p['name'], p['brand']) for p in PRODUCTS}) == len(PRODUCTS)
    for product in PRODUCTS:
        assert product['category'] == 'Спортивное питание'
        assert urlsplit(product['source_url']).hostname in {'www.bombbar.ru', 'primekraft.ru', 'www.ozon.ru'}
        for nutrient in ('kcal', 'protein_g', 'fat_g', 'carbs_g'):
            expected = product['source_nutrition'][nutrient] * 100 / product['source_basis_g']
            assert product[nutrient] == pytest.approx(expected, abs=0.005)
        assert product['portion_g'] > 0
        assert 0 < product['kcal'] <= 900
        assert sum(product[k] for k in ('protein_g', 'fat_g', 'carbs_g')) <= 100.1


def test_sports_products_import_and_are_searchable_with_portions(client, seeded):
    for product in PRODUCTS:
        response = client.get('/api/products/search', params={'q': product['name']})
        response.raise_for_status()
        matches = [p for p in response.json() if p['name'] == product['name'] and p['brand'] == product['brand']]
        assert len(matches) == 1, product['name']
        match = matches[0]
        for nutrient in ('kcal', 'protein_g', 'fat_g', 'carbs_g'):
            assert match[nutrient] == product[nutrient]
        assert match['portion_g'] == product['portion_g']
        assert match['portion_name'] == product['portion_name']
    assert seeded[1]['products'] == 0  # importing the same catalog again adds no duplicates


def test_expanded_sports_catalog_covers_requested_brands_and_portions():
    expanded = [p for p in PRODUCTS if p.get('source_batch') == 'sports-expansion-2026-12-07']
    assert len(expanded) == 248
    assert {p['brand'] for p in expanded} == {'Bombbar', 'Chikalab', 'Snaq Fabriq', 'MADFIT', 'Первый русский протеин'}
    assert len({p['source_url'] for p in PRODUCTS}) == len(PRODUCTS)
    assert all(len(p['name']) <= 100 for p in expanded)  # searchable through the normal query limit
    prp = [p for p in expanded if p['brand'] == 'Первый русский протеин']
    assert len(prp) == 5
    assert all(p['source_basis_g'] == p['portion_g'] == 30 for p in prp)
    lemon = next(p for p in prp if 'Лимон' in p['name'])
    chocolate = next(p for p in prp if 'Шоколад' in p['name'])
    assert lemon['source_nutrition']['kcal'] == 122
    assert chocolate['source_nutrition']['kcal'] == 127
    whey = next(p for p in expanded if p['name'] == 'Сывороточный протеин Whey Protein Pro - Банан-манго')
    assert whey['portion_g'] == 30  # a serving, never the 450/900/1800 g tub
    wafer = next(p for p in expanded if p['name'] == 'Протеиновая вафля Bombbar - Тирамису')
    assert wafer['portion_g'] == 32
