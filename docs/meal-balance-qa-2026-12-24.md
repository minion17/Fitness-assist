# Meal-plan quality audit — 2026-12-24

Baseline 5c53177 vs revised planner, using the same previous-night synthetic 20 profiles × 6 generation/renewal cycles (including planned meal replacements and day rebuilds). 120 plans, 822 days and 2630 meals each.

| Metric | Baseline | Updated |
|---|---:|---:|
| Daily calorie difference >10% | 19 | 8 |
| Daily protein difference >25% | 165 | 33 |
| Daily fat difference >25% | 318 | 89 |
| Daily carbohydrate difference >25% | 239 | 66 |
| Over budget, among 90 budgeted plans | 26 | 26 |
| Allergens matching catalog restriction tags | 0 | 0 |
| Adult ingredient mass median / p95 / max (g; not cooked weight) | 499 / 874 / 1211 | 486 / 840 / 991 |

The generator now ranks dishes against normalized residual nutrition targets, then refines only existing ingredient quantities within realistic bounds. Existing recipe slots/cooking groups, fixed vegetables/seasonings, selected cooking appliances, exclusions and locked dishes remain intact. A price-led fallback preserves an opportunity to fit tight budgets; one adult meal's ingredient weight is capped at up to 1000 g, snack at up to 650 g, and possible departures from the selected daily targets are displayed. Tight budgets and restrictive diets can make exact nutrition targets unattainable: these are estimates, not prescriptive or medical guarantees.

The API additionally rejects non-finite, negative, gross physically impossible, inconsistent-total and incomplete meals before saving; the base portion weight is independent of the multiplier when recording a plan meal. Historical empty snapshots remain readable and contain no confirmable meals. Existing historical diary entries are not rewritten by this change.

A second deterministic regression matrix (120 combinations of intake targets, dietary types, duration, batch mode, budget and shared meals) lives in frontend/src/mealBalanceAudit.test.ts. It checks calorie/KBЖУ quality, ingredient-derived totals, restrictions, weight caps and exact shopping quantities. The larger previous-night fixture is intentionally not committed.
