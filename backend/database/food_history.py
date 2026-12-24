"""Diary values frozen per 100 g, independent of subsequent catalog edits."""
from math import fsum
from sqlalchemy import case, func
from backend.database.models import FoodLog, Product

NUTRIENTS = ("kcal", "protein_g", "fat_g", "carbs_g")
SNAPSHOT_FIELDS = (*NUTRIENTS, "name", "brand", "category", "barcode", "portion_g", "portion_name",
                   "piece_g", "piece_name", "ml_g", "tbsp_g", "unverified")


def snapshot_product(product: Product) -> dict:
    return {field: getattr(product, field) for field in SNAPSHOT_FIELDS}


def snapshot_of(log: FoodLog, product: Product) -> dict:
    """Legacy rows capture only the currently available values during migration."""
    return log.nutrition_snapshot if log.nutrition_snapshot is not None else snapshot_product(product)


def nutrient_col(field: str):
    return func.coalesce(FoodLog.nutrition_snapshot[field].as_float(), getattr(Product, field))


def text_col(field: str):
    return case((FoodLog.nutrition_snapshot.is_(None), getattr(Product, field)), else_=FoodLog.nutrition_snapshot[field].as_string())


def amount_nutrients(snapshot: dict, grams: float) -> dict:
    k = grams / 100
    return {field: snapshot[field] * k for field in NUTRIENTS}


def day_totals(values: list[dict]) -> dict:
    return {field: round(fsum(v[field] for v in values), 1) for field in NUTRIENTS}
