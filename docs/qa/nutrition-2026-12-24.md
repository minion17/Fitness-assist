# NEXTLY nutrition audit remediation — 2026-12-24

Base: `5c53177b178bc035cc02685591772827f23f32d5`. Changes are built and tested independently of production, with synthetic user records only.

## Scope and known issues addressed

- Diary rows preserve their measured quantity, nutrition, and product presentation snapshot. Editing an underlying product or recipe no longer rewrites prior records. Daily totals use unrounded inputs and round once; history, calendar, export, PDF report, bot card, recap and reward calculations read the frozen values. An explicit recorded zero is different from no entry.
- Individual food requests use a persistent request UUID; repeated requests and cancellations are idempotent and user-scoped, including out-of-order cancellation. Concurrent meal reward settlement is serialized. Invalid amount/unit combinations and incomplete/nonfinite nutrition are rejected before writing. The UI shows errors and pending status instead of guessing quantities.
- The catalogue preserves brand, preparation, sugar-free, and decimal percentage constraints; a successful exact match is not padded by irrelevant fuzzy results. Added 109 sourced entries (96 USDA reference products, 13 manufacturer-label products, with market and serving basis). See [catalogue sources](../nutrition-catalog-2026-12-24.md).
- Local food caches and pending queues are scoped to the current account; old unowned data is quarantined rather than replayed into another user's diary. An incomplete offline past day is not shown as a complete daily target. Terminally rejected individual food writes are kept in an account-scoped review list with reason/date/quantity, not counted or automatically replayed.
- The plan generator balances nutrition and variety within portion, dietary, equipment, cooking and budget constraints; deviations remain visible. Invalid plans are rejected before persistence and the recorded portion has a stable base weight.

## Baseline and final controlled comparisons

The original 20 synthetic profiles for 30 days were reproduced before changes: 600 unique user-days, 23,204 API requests, no unexpected HTTP status, 214 calendar/diary rounding differences, 123 empty food searches, 2,730 diary rows.

Curated search acceptance (different, stricter controlled matrix than the old audit): 34/114 → 114/114. New catalog/backend acceptance tests also check provenance, cold cached records, and cross-account isolation.

Same 20 profiles, 120 generated menu plans, 822 days with meal substitutions and day rebuilds:

| Metric | Baseline | Updated |
| --- | ---: | ---: |
| Days differing from calorie target by more than 10% | 19 | 17 |
| Days differing from protein target by more than 25% | 165 | 57 |
| Days differing from fat target by more than 25% | 318 | 100 |
| Days differing from carbohydrate target by more than 25% | 239 | 86 |
| Plans over budget, among 90 with a budget | 26 | 25 |
| Median unique non-repeat dish share | 71.4% | 73.3% |
| Consecutive same-slot dishes not intentionally batch-repeated | 110/1630 | 125/1630 |
| Tagged allergen hits | 0 | 0 |

All 25 over-budget plans warn explicitly. All 120 updated snapshots pass the server validator. The variety adjustment deliberately trades some numerical optimization for a broader menu. These results are software quality checks and not evidence of clinical benefit or nutritional adequacy for any individual person.

A cloud copy of the pre-migration synthetic database (20 accounts and 2,377 food-log rows through day 26) was migrated and initialized a second time after editing a product. All 2,377 snapshots were populated; aggregate unrounded calorie values were identical to the pre-migration total, and snapshot fingerprints remained unchanged. This validates additive migration semantics on test data, not a production migration window.

## Known rollout and data limitations

- Existing historical diary rows can be frozen only from their currently available values. Numbers silently changed in the past cannot be recovered without original evidence.
- Previously imported zero-valued unknown macros cannot always be identified without the source label; new incomplete imports are refused, not fabricated.
- Exact manufacturer figures apply to the stated SKU and market, not every packaging variant. Label per 100 ml is correct for volume; absent a measured density, gram conversion is approximate and labeled.
- Offline bulk write requests (batch, copy meal, saved set, AI confirmation) have one-flight UI guards but are not generally server-idempotent on a new ambiguous network retry. Repeating intentionally still works. This is separate from deduplicated individual food writes.
- Old unowned client queues must not be assigned to an account automatically. Keep them quarantined for deliberate recovery.
- PostgreSQL test package lacks pg_trgm; bounded fallback search is exercised, production extension latency remains unbenchmarked. Migration must be applied on a backup/staging database before live release.
