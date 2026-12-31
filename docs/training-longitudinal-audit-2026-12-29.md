# NEXTLY — longitudinal training QA

Base: `4dbb7244b92ec68ae05103ac0b0c65cde43e7eab`. This is a separate review candidate, not deployment or athlete-outcome research.

## Confirmed defects and changes

- Mixed working weights: the engine previously returned no numeric target after an under-range or hard set when observed working weights were non-uniform. Now it reduces the specific slots with a confirmed small equipment step; two consecutive hard comparable exposures reduce every known slot. Other slots never increase. Unknown safe steps remain manual.
- Phase transitions: the most recent changed-dose record was excluded from block summaries and valid starting weights could be lost (or older records could outweigh recent missed work). Transfer only complete, in-range, non-hard and sufficiently recent observed starter weights. Uniform loads can be retained; mixed slots are retained individually and unknown additional slots are manual. The block UI displays partial prescriptions, not a fictional complete weight.
- Eight-round advanced barbell plan: originally two calibration, two build, review, two strength-practice, review rounds left no third matching-dose opportunity to apply progression earned after two observations. With a validated starter for every priority barbell exposure, the plan now opens one additional build round by shortening calibration from two to one. Unconfirmed starter, beginner/intermediate and non-barbell paths retain previous calibration. Mid/final review and actual effort checks remain; no calendar-driven load increase.

## Signed API journal scenarios

Temporary PostgreSQL 17.12; synthetic user accounts, actual preview/save, log every approach, explicit per-set effort, complete session, inspect history and block review, save successor. Only wall clock accelerated; no mock of exercise feedback or plan decision. Successful application of an increase means the test wrote the recommendation to its next synthetic training log, not measurable improvement in a person.

| Advanced bench case | Completed workouts | Logged sets | Priority-day increases | Mixed regressions |
|---|---:|---:|---:|---:|
| 4 rounds: hard mixed slot | 8 | 76 | 0 | 1 |
| 8 rounds: steady easy work | 16 | 164 | 1 | 0 |
| 12 rounds: steady easy work | 24 | 252 | 2 | 0 |
| 4 rounds: under-range final session | 8 | 76 | 0 | 0 |
| Total | 56 | 568 | 3 | 1 |

4 rounds are intentionally a short calibration/work/review block; improvement is not guaranteed. The recorded hard mixed load of 80/70/70 kg produced 77.5/70/70 for the same planned dose. Final missed reps override older evidence and the next starter is manually determined. The test checks ownership isolation, complete log counts and successor review linkage.

## Additional test coverage

27 combinations (4/8/12 rounds × beginner/intermediate/advanced × weekly/2-2/7-7 schedules): phase coverage, no weight ramp due only to the calendar, two distinct comparable observations, duplicate day guard, explicit same-day sleep guard, phase hold, hard/repeated hard, missed reps, missing set, stale and future log behavior. An additional test checks eligibility for shortened calibration. Existing training API, planner, history, reviews, verification, stock and bodyweight tests are included in the targeted suite. Frontend verifies partial-weight rendering and current adaptive input protections.

## Limits

No clinical validation, coach review or real athlete progression data. The fatigue/readiness model is heuristic; it cannot measure physiological recovery. No production, billing or user records accessed. Cardio integration and wearables are separate review changes. Keep this diff isolated and review with the latest main before integration.

Verified final targeted run: **343 passed** (including 28 new matrix cases and 4 signed API trajectories); 11 frontend tests passed and TypeScript build succeeded. One dependency deprecation warning only.
