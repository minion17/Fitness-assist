"""One recorded product must keep its original nutrition in every diary consumer."""
import csv
import io
import zipfile

import pytest

from conftest import new_user_headers


@pytest.fixture
def edited_product(client):
    h = new_user_headers()
    user_id = client.post('/api/auth', headers=h).json()['id']
    data = {'name': 'QA historical product', 'kcal': 100, 'protein_g': 15, 'fat_g': 2, 'carbs_g': 5}
    product = client.post('/api/products', json=data, headers=h).json()
    response = client.post('/api/food-logs', headers=h, json={'product_id': product['id'], 'amount_g': 100, 'meal_type': 'breakfast'})
    assert response.status_code == 200
    log = response.json()
    changed = client.post('/api/products', headers=h, json={**data, 'kcal': 200, 'protein_g': 25, 'carbs_g': 15})
    assert changed.status_code == 200
    assert changed.json()['id'] == product['id']
    return user_id, log['id']


@pytest.mark.parametrize('surface', ['export', 'report', 'summary', 'bot_card'])
def test_recorded_nutrition_does_not_change_in_other_views(client, edited_product, surface):
    from backend.api.ai import summary_data
    from backend.api.feedback import build_export
    from backend.api.report import gather
    from backend.bot.chat import card_text
    from backend.database.db import SessionLocal
    from backend.database.models import User

    uid, log_id = edited_product

    async def read():
        async with SessionLocal() as session:
            user = await session.get(User, uid)
            if surface == 'export':
                raw = await build_export(session, user)
                with zipfile.ZipFile(io.BytesIO(raw)) as z:
                    rows = list(csv.DictReader(io.StringIO(z.read('питание.csv').decode('utf-8-sig')), delimiter=';'))
                assert len(rows) == 1
                return float(rows[0]['Ккал']), float(rows[0]['Белки'])
            if surface == 'report':
                report = await gather(session, user, 7)
                entries = [e for _, day in report['nutrition']['diary'] for e in day]
                assert len(entries) == 1
                return entries[0]['kcal'], entries[0]['protein']
            if surface == 'summary':
                value = await summary_data(session, user, 'day')
                return '100 ккал, Б 15' in value, '200 ккал, Б 25' in value
            value, ids = await card_text(session, user, None, 'breakfast', [log_id])
            assert ids == [log_id]
            return '100 ккал' in value and 'Б 15' in value, '200 ккал' in value

    actual = client.portal.call(read)
    assert actual == ((100, 15) if surface in ('export', 'report') else (True, False))


def test_month_wrap_uses_recorded_product_name_after_catalog_rename(client, edited_product):
    from backend.api.wrap import wrap_numbers
    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import FoodLog, Product, User

    uid, log_id = edited_product

    async def read():
        async with SessionLocal() as session:
            user = await session.get(User, uid)
            log = await session.get(FoodLog, log_id)
            product = await session.get(Product, log.product_id)
            product.name = 'QA renamed catalog item'
            await session.commit()
            return await wrap_numbers(session, user, clock.today().strftime('%Y-%m'))

    result = client.portal.call(read)
    assert result['breakfast'] == {'name': 'QA historical product', 'times': 1}
