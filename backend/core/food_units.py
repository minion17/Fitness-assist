"""Validate displayed quantities against the product's stored gram conversions."""
import math
from decimal import Decimal,ROUND_HALF_UP
from fastapi import HTTPException


def round_food(value,places=1):
    return float(Decimal(str(value)).quantize(Decimal(1).scaleb(-places),rounding=ROUND_HALF_UP))


def scaled_food(product,amount_g):
    factor=Decimal(str(amount_g))/100
    return {key:Decimal(str(getattr(product,key)))*factor for key in ('kcal','protein_g','fat_g','carbs_g')}


def validate_counted_amount(product, amount_g, unit, qty):
    if unit is None and qty is None:
        return
    if not unit or qty is None:
        raise HTTPException(422,'Укажи единицу и количество вместе или введи вес в граммах')
    units={'г':1}
    for label,value in [(product.piece_name or 'шт',product.piece_g),(product.portion_name or 'порция',product.portion_g),('мл',product.ml_g),('стакан',250*product.ml_g if product.ml_g else None),('ст. л.',product.tbsp_g or (round_food(Decimal(str(product.ml_g))*15) if product.ml_g else None))]:
        if value is not None and math.isfinite(value) and value>0:
            units.setdefault(label,value)
    if 'ст. л.' in units:units['ч. л.']=round_food(Decimal(str(units['ст. л.']))/3)
    if unit not in units:
        raise HTTPException(422,'Для этой единицы нет пересчёта. Укажи вес в граммах')
    # The interface transmits grams rounded to 0.1 g. Do not silently trust a mismatched label.
    expected=qty*units[unit]
    if not math.isfinite(expected) or not math.isclose(amount_g,expected,rel_tol=0,abs_tol=.051):
        raise HTTPException(422,'Вес не соответствует выбранному количеству и единице')
