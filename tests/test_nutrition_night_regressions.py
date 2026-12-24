import pytest
from pydantic import ValidationError


@pytest.mark.parametrize("name,category,portion", [
    ("Шоколад тёмный 70–85%", "Сладости", None),
    ("Свиной фарш", "Мясо и птица", None),
    ("Руккола", "Овощи", None),
    ("Морская капуста", "Овощи", None),
    ("Виноград", "Фрукты и ягоды", None),
    ("Сахар-песок", "Сладости", None),
    ("Сухое молоко", "Молочные продукты", None),
    ("Молоко сгущённое с сахаром", "Молочные продукты", None),
    ("Какао-порошок", "Сладости", None),
    ("Протеиновая вафля Bombbar - Капучино", "Спортивное питание", 40),
    ("Изотоник Pro - Арбуз", "Спортивное питание", 25),
    ("Протеиновый холодный кофе - Карамельный раф", "Спортивное питание", 30),
    ("Протеин сывороточный — Молочный шоколад", "Спортивное питание", 30),
])
def test_solid_food_has_no_inferred_liquid_units(name, category, portion):
    from backend.api.quick_food import product_out
    from backend.database.models import Product
    p = Product(id=1, name=name, category=category, kcal=300, protein_g=15, fat_g=10, carbs_g=30, portion_g=portion)
    data = product_out(p)
    assert data["ml_g"] is None
    assert data["tbsp_g"] is None


@pytest.mark.parametrize("name,category,density", [
    ("Кока-кола", "Напитки", 1),
    ("Молоко 3.2%", "Молочные продукты", 1.03),
    ("Кефир 2.5%", "Молочные продукты", 1),
    ("Сок яблочный", "Из штрихкода", 1),
    ("Йогурт питьевой", "Молочные продукты", 1),
    ("Газировка сладкая (лимонад)", "Напитки", 1),
    ("Протеиновый коктейль на воде", "Напитки", 1),
])
def test_real_drinks_keep_liquid_units(name, category, density):
    from backend.api.quick_food import product_out
    from backend.database.models import Product
    p = Product(id=1, name=name, category=category, kcal=30, protein_g=0, fat_g=0, carbs_g=7,
                ml_g=(density if density != 1 else None))
    data = product_out(p)
    assert data["ml_g"] == density
    assert data["tbsp_g"] == round(15 * density, 1)


@pytest.mark.parametrize("item,slot", [
    ({"product_id": 1, "amount_g": 100, "qty": -1}, None),
    ({"product_id": 1, "amount_g": 100, "qty": 0}, None),
    ({"product_id": 1, "amount_g": 100, "qty": 5001}, None),
    ({"product_id": 1, "amount_g": 100, "qty": "oops"}, None),
    ({"product_id": 1, "amount_g": 100, "unit": "x" * 13}, None),
    ({"product_id": 1, "amount_g": 100}, "25:99"),
    ({"product_id": 1, "amount_g": 100}, "oops"),
    ({"product_id": 1, "amount_g": 100}, "12:12345"),
])
def test_batch_rejects_invalid_optional_inputs(item, slot):
    from backend.api.kitchen import BatchIn
    with pytest.raises(ValidationError):
        BatchIn(meal_type="snack", snack_slot=slot, items=[item])


def test_batch_preserves_valid_qty_and_portion(client, seeded):
    from conftest import new_user_headers
    h = new_user_headers()
    egg = next(p for p in client.get("/api/products/search", params={"q": "яйцо куриное"}).json() if p["name"] == "Яйцо куриное")
    r = client.post("/api/food-logs/batch", headers=h, json={"meal_type": "snack", "snack_slot": "16:45",
        "items": [{"product_id": egg["id"], "amount_g": 110, "unit": "шт", "qty": 2}]})
    assert r.status_code == 200
    item = client.get("/api/food-logs", headers=h).json()["items"][0]
    assert (item["amount_g"], item["unit"], item["qty"], item["snack_slot"]) == (110, "шт", 2, "16:45")
    assert item["kcal"] == round(egg["kcal"] * 1.1, 4)
