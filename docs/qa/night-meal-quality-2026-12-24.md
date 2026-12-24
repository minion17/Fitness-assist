# Night QA: NEXTLY personalized meal quality (task 5)

Base: `c0bf74650eea105e743322a4ca8f6da9d273f30e`. Scope: deterministic meal planner, costs/quantities and quality feedback; no changes to food logging, live data or production.

## Specification and acceptance

1. Measure the checked-in 120-combination fixture on the base, and run a separately reproducible 20 synthetic profiles × 6 plans (120 plans/822 days) with relevant restrictions, family and child portions, budget, training-day factors, explicit selected meals, cooking modes and manually altered menus. The earlier 20-profile/822-day artifact is explicitly not in Git; the new fixture is not a replay of that exact historical workload. Record baseline and candidate outputs of both identical fixtures.
2. Reduce the count and severity of calorie deviations >10% and macro deviations >25% by comparing actual ingredient-derived daily totals to selected-meal/day-factor targets. Preserve menu diversity and legitimate batch repeats; do not make exact nutrition guarantees when incompatible constraints prevent it. Test explicit snacks, cooking groups, replacement and rebuild coherence.
3. Correct basket estimates and shopping quantities using only the existing documented catalog/price data. Distinguish whole packages, estimated required raw edible quantities and consumed portions; make price coverage, stale/unknown data, budget overrun and approximate conversions explicit. Do not fetch or fabricate prices; verify all shopping weights, package counts and totals against independently reconstructed sums.
4. Strict exclusions and appliances; reject unknown allergies or impossible combinations; never weaken exclusions to fit targets. Preserve reasonable portion caps and existing recipes. Preserve locked dishes where valid and avoid silently changing user-entered constraints.
5. Regression checks: math, allergens, portions, per-day totals and prices, group integrity, diversity; report remaining infeasible budgets and targets, not clinical or nutritional efficacy. Build and test in isolated worktree; commit only this task.

## Measured baseline (before implementation)

On the checked-in 120-plan/816-day fixture: calorie misses >10% 1, protein/fat/carbohydrate misses >25% 50/9/11, 24 displayed over budget, 56 of 60 actual whole-package baskets over budget; 302/2120 same-slot consecutive repeats. The earlier pantry pricing policy counted only used grams while showing whole packs in shopping. Correctness requires whole-package pricing; do not compare cash budgets against old prorated figures as equivalent metrics.

On the new 120-plan/822-day fixture: 90 budgets; calorie misses 1, P/F/C 79/0/14; 26 displayed over budget but 59 actual whole-package baskets exceeded their budgets; all 120 basket totals underrepresented whole packages. 208 distinct non-repeat recipes, median per-plan unique share .68, 137/1928 consecutive same-slot repeats (excluding intentional batch repeats), adult ingredient mass median/P95/max 463/775/999 g. No reported math, tagged-allergen, cooking-group or warning errors. Four separate regressions reproduced failures on the base: explicit snack target −48%, basket/household consumed cost mismatch, lock on repeat broke shared dinner/lunch group, ingredient swap in repeated portion failed to modify original cooking.

An intermediate verified stage with correct whole-pack estimates, factor-aware choice and stronger protein tail weighting had 25/90 budgets exceeding, no understated basket, 5 calorie misses, P/F/C 42/8/21, 195 distinct recipes, median unique share .64, 163/1928 consecutive repeat; 467/801/999 g ingredient mass. This is not the final candidate and includes a measured variety/other-macro tradeoff. The first four regression tests passed after the core bug fixes; final tests will be rerun after reconstruction from the tool history because the initial ephemeral computer lost its tmpfs.

## Final deterministic 822-day comparison (candidate)

| Metric | Base | Candidate |
|---|---:|---:|
| Calories >10% | 1 | 2 |
| Protein >25% | 79 | 53 |
| Fat >25% | 0 | 4 |
| Carbs >25% | 14 | 17 |
| Actual whole-package budgets exceeded (of 90) | 59 | 26 |
| Understated baskets (of 120) | 120 | 0 |
| Consecutive same-slot repeats (of 1928, excluding batch repeats) | 137 | 107 |
| Distinct non-repeat recipes | 208 | 202 |
| Median plan unique share | .68 | .67 |
| Adult ingredient mass median/P95/max (g) | 463/775/999 | 460/801/1000 |

Candidate passed all frozen-workload assertions: 120 plans, 822 days, 12 modified menus, no generation, arithmetic, allergen-tag, cooking-group or required-warning errors. Residual daily deviation P95/max: energy 2.45%/12.53%, protein 27.27%/50%, fat 15.97%/35.69%, carbs 21.56%/34.7%. Budget excess is estimated using the existing source data; price inventory is not live. Correct cash accounting and better consecutive variety do not constitute across-the-board macro improvement: some calories/fat/carbs tails and absolute variety regressed. High-protein, restrictive, low-budget combinations remain an explicit follow-up, not a nutritional guarantee. The next iteration should explore a bounded multiobjective search over recipe substitutions and package reuse rather than simply raising grams or dropping constraints. No new prices or nutrient figures were invented.

A final tail-penalty experiment (six passes, stronger energy and macro tail loss) improved the initial candidate’s 6/58/5/19 misses to 4/53/4/19, budget count unchanged, while two additional distinct recipes appeared and one fewer consecutive repeat. It remains a tradeoff: fat/carbs and calorie tails are slightly worse than the actual base on this harder fixture.

A bounded snack-only repair improved the tuned 4/53/4/19 to **2/53/4/17**, same 26/90 over-budget, no understated basket, no correctness/constraint errors, no extra mass or unique-recipe loss; consecutive repeats changed from 106 to 107, still well below 137. Remaining two calorie outliers are case 27 day 6 (omnivore daily cooking, 3464/3960 kcal, −12.53%) and case 57 day 6 (vegetarian daily cooking, 3485/3960 kcal, −11.99%). Both have a 6000-ruble aggregate household budget. Within the allowed eligible snack substitutions, none could correct the deficit without violating the basket or macro-tail constraints. A wider cooking-group-aware search is deferred.

Checked-in 120/816 before bounded snack repair: 0/26/0/11 misses vs base 1/50/9/11, 38 of 60 whole baskets over budget vs 56, repeats 199/2120 vs 302/2120. Server meal-planner/saved-plan/diary/preferences contracts: 21 passed. UI and optimizer retest before repair: 89/89 passed; follow-up 72-test run had one 5.246 s timeout in a 96-plan loop (no assertion failure), rerun with 30 s bound passed. Production build passed before repair; integration recheck requested.
