"""A compact, truthful snapshot used by the weekly poster (no model calls or guessed data)."""
from decimal import Decimal, ROUND_HALF_UP


def one_decimal(value: float) -> float:
    return float(Decimal(str(value)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def is_strike_day(row: dict) -> bool:
    """Real activity, not a freeze spent to preserve a streak."""
    return bool((row.get("kcal") or 0)>0 or (row.get("water_ml") or 0)>0 or
                (row.get("workouts") or 0)>0 or (row.get("habits") or 0)>0)


def summarize(rows: list[dict], streak: int, weights: list[float]) -> dict:
    logged = [r for r in rows if r["kcal"] > 0]
    with_target = [r for r in logged if r.get("goal", 0) > 0]
    good = [r for r in with_target if abs(r["kcal"] - r["goal"]) <= .1 * r["goal"]]
    best = min(good, key=lambda r: (abs(r["kcal"] - r["goal"]) / r["goal"], r["date"]), default=None)
    water = [r["water_ml"] for r in rows if r["water_ml"] > 0]
    return {
        "start": rows[0]["date"], "end": rows[-1]["date"], "days": len(rows),
        "food_days": len(logged), "norm_days": len(good) if with_target else None,
        "workouts": sum(r["workouts"] for r in rows), "streak": max(0, streak),
        "strike_days": sum(bool(r.get("strike", is_strike_day(r))) for r in rows),
        "active_days": sum(bool(r["kcal"] > 0 or r["water_ml"] > 0 or r["workouts"]) for r in rows),
        "avg_kcal": round(sum(r["kcal"] for r in logged) / len(logged)) if logged else None,
        "bars": [{"kcal": round(r["kcal"]), "goal": round(r.get("goal", 0))} for r in rows],
        "water_l": one_decimal(sum(water) / len(water) / 1000) if water else None,
        "water_days": len(water),
        "weight_delta": one_decimal(weights[-1] - weights[0]) if len(weights) >= 2 else None,
        "best": {"date": best["date"], "kcal": round(best["kcal"]), "goal": best["goal"]} if best else None,
        "statuses": ["norm" if r in good else "logged" if r in logged else "empty" for r in rows],
        "activity": [{"date": r["date"], "workouts": r["workouts"], "water_ml": r["water_ml"],
                      "food": "norm" if r in good else "logged" if r in logged else "empty",
                      "food_pct": int(Decimal(str(r["kcal"] / r["goal"] * 100)).quantize(Decimal("1"), rounding=ROUND_HALF_UP)) if r in with_target else None} for r in rows],
    }
