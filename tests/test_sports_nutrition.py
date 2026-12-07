import json
from pathlib import Path
from urllib.parse import urlsplit

import pytest

CATALOG = Path(__file__).resolve().parents[1] / 'content/products/products.json'
PRODUCTS = [p for p in json.loads(CATALOG.read_text()) if p.get('source_checked_at') == '2026-12-07']


def test_sports_products_have_traceable_per_100g_nutrition():
    assert len(PRODUCTS) == 20
    assert len({(p['name'], p['brand']) for p in PRODUCTS}) == len(PRODUCTS)
    for product in PRODUCTS:
        assert product['category'] == 'Спортивное питание'
        assert urlsplit(product['source_url']).hostname in {'www.bombbar.ru', 'primekraft.ru'}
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
