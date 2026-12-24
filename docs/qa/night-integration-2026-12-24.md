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

## Final consolidated evidence

All six final workstream commits are ancestors of the integrated code at `51a30448b91cf8830a47331a920da02fa0bc70f0`. The final run was performed against that exact code; this report-only commit adds no runtime changes.

- Frontend: 82 test files, **501/501 tests passed**, exit 0. Full suite used two workers and a 20-second test timeout for the shared cloud host. The owner-only questionnaire-resume assertion was updated to reflect the privacy contract. Targeted navigation, questionnaire, service worker and menu quality tests: 12/12 passed.
- Backend: **702/702 tests passed**, exit 0 on isolated PostgreSQL, including backup/restore. Earlier preliminary run had a missing optional SOCKS test-environment dependency and a missing pg_dump executable; provisioning these corrected the environment, and the clean full rerun passed.
- Production frontend build: TypeScript + Vite passed, exit 0. Lint exit 0 (warnings remain), git diff --check clean. Build warns on chunks >500 kB, including the exercise catalog: investigate further during release performance work.
- Health and lab functionality remains staging/dev-only with synthetic data; no real records, no medical recommendations, no trainer disclosure. Live legal, privacy and security checks are a release gate.
- No physical iOS/Android Telegram WebView run or real-browser smoke confirmation was possible on the available machines; mobile asset data and automated tests are not a substitute. Retain the checked-in browser harness for device QA.
- Work was isolated from main and production. Repository identity was confirmed as public `minion17/Fitness-assist` with connector-reported push permission and existing review branches. Publication of this new review branch was not verified; a push attempt was blocked by the execution approval gate and local Mac access disconnected. Deliver a verified incremental Git bundle if remote approval remains unavailable.
