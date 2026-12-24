# Nutrition catalog expansion and search quality (2026-12-24)

## What changes
- Brand identity, preparation state, zero sugar and decimal percentages are preserved.
  Generic stem matching no longer turns «кола» into «колбаса». A successful search is not padded with fuzzy suggestions; a miss for a single ordinary word still supports typo correction. Compound failed requests remain empty, rather than silently relaxing constraints.
- Both online and offline matching support everyday aliases. The offline result also considers brand names, handles punctuation and decimal separator variants, and applies an exact-identity test. The on-device cache is per account. Old unscoped entries have unknown ownership and are ignored; anonymous access does not persist private catalog products.
- The cold cache now includes the 109 public curated records in addition to the user's own/eaten products and up to 500 common plain products. The server verifies ownership of any returned private record.
- 96 USDA reference foods cover dry and cooked grain/pasta/rice, legumes/tofu, sausages and snacks. 13 manufacturer-label product entries cover Heinz, Activia, Alpro, Pepsi, Coca-Cola and two specifically identified sports supplements. The public reference seed is append-only, preserving existing same-name/brand records. USDA prepared entries with prior equivalent names are distinguished by a source qualifier rather than rewriting the existing food.
- These supplements are catalog entries only, not medical recommendations. Vitamins/other products of unknown nutrition are not invented as all-zero food items.

## Sources and numerical limits
- USDA Standard Reference 28, public-domain source: https://fdc.nal.usda.gov/download-datasets/
- Archive: https://fdc.nal.usda.gov/fdc-datasets/SR-Legacy-Archive/sr28abbr.zip
- Rebuild the selected rows with: `python content/products/build_sr28_expansion.py sr28abbr.zip`.
- `sr28_expansion.json` retains each NDB identifier, USDA food description, exact source values per 100 g and source URL. USDA generic reference values are illustrative foods (not Russian brand labels); USDA total carbohydrate by difference may include fibre unlike European labelling.
- `label_expansion_20261224.json` includes manufacturer URLs, market where applicable, the data observed on 2026-12-24, source serving basis and original reported numbers. Only numeric label facts and product identification are stored, not copyrighted marketing text or images. The Heinz Baked Beanz entry is converted from the published half of a 415 g can, with normal label rounding.
- UK Pepsi and Alpro beverages are not claimed to represent Russian formulas. For label values per 100 ml, the existing mass-based app uses an explicit approximation of 1 g/ml. The volume result uses label values directly; grams are approximate. The API exposes optional `nutrition_basis_ml` and `density_approximate` metadata on a confirmed matching public row, and flags inferred liquid densities as approximate. A manufacturer label with incomplete nutritional information is not inserted.
- No doses or health effects are inferred, no new barcode guesses, no changes to historical user records.

## Test coverage
- `tests/test_catalog_quality.py`: 105 audited intent queries (expected product in first three results), five unrelated searches required to remain empty, four never-return-sausage cola tests, complete cold-cache source and value checks across all 109 rows and idempotent import, and an online/offline search-term drift test.
- `frontend/src/catalog.test.ts`: existing word-start/ranking tests; exact-match brand/state tests; account A/B, anonymous, legacy and delayed-response isolation.
- Cloud PostgreSQL 16 isolated test DB; no live data or external catalog call. The cloud PostgreSQL distribution lacks pg_trgm, so its bounded Unicode fallback was tested; this does not benchmark production index latency.

Repeated equivalent cloud acceptance corpus (114 request-level checks) at base 5c53177: 34 pass, 80 fail. Updated corpus: 114/114 pass. New reference/cache and term tests bring the original updated run to 116/116.
Final isolated acceptance run: 117/117 (including the public identity metadata guard). Existing selected backend regressions: 12/12. Frontend catalog: 3/3; TypeScript --noEmit: passed.
