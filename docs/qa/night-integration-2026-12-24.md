# NEXTLY night shift — 24–25 December 2026

Base: `c0bf74650eea105e743322a4ca8f6da9d273f30e` from `review/nextly-progress-calendar-20261224`. Separate review only; never overwrite main or production. Synthetic records only.

## Work streams and acceptance

1. Account isolation: scope active workouts and private caches; never adopt unowned legacy data; check account switching, resume, logout and API ownership.
2. Bulk food integrity: stable per-user request ID and immutable payload for batch writes, copies, sets and AI confirmation; atomic ledger and XP; retry, conflict, cancel/undo, offline, cross-user tests.
3. Health tracking: protected staging-only server storage, versioned consent/revocation, lab values and supplement schedule/marks, export/delete; no diagnoses, recommendations, real client medical data or trainer sharing. Production requires legal/security approval.
4. Training engine: deterministic diverse personas and longitudinal matrix; equipment/goal/volume/time/progression constraints; repair confirmed failures, distinguish product heuristics from research; no human-efficacy claim.
5. Meal plan: exact controlled baseline comparison; realistic portion/budget/quantity constraints; no invented prices or macros or allergen violations, report remaining deviations and tradeoffs.
6. Mobile quality: measure asset/bundle load, coherent update/offline shell, preserve session, small-screen/weak-link/camera checks, safe telemetry; list remaining physical iOS/Android Telegram tests.

## Integration gate

Each stream has a separate specification, worktree, regressions and commit. Reconcile overlapping App.tsx, models.py and offline.ts. After integration build/lint, full frontend/backend suites on isolated PostgreSQL, and focused UI/browser checks. Verify exact remote review commit or hand over verified Git bundle if authorization is unavailable. Do not claim production or main updated.

First cloud executor reset unexpectedly during concurrent tests and erased ephemeral /tmp. Recreated on persistent workspace volume; workers restore observed code from their tool histories and checkpoint before tests. Prior results, where not reproducible after reset, are reported as preliminary rather than final.
