#!/usr/bin/env bash
# Read exact parent source into a temporary test module. Nothing installed or
# written to the running app. Use a disposable review checkout with npm ci.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
base=62467d3f07db1eab243c9a02b563410fbefd718f
reference=frontend/src/_mealVarietyBaseline.ts
audit=frontend/src/_mealVarietyCompare.test.ts
[[ ! -e "$reference" && ! -e "$audit" ]] || { echo "Temporary audit files already exist; refuse to overwrite." >&2; exit 1; }
trap 'rm -f -- "$reference" "$audit"' EXIT
[[ "$(git rev-parse "$base^{tree}")" = 5e2798121fa85ba309a56721bf0318ac761d250b ]]
git show "$base:frontend/src/mealPrototype.ts" >"$reference"
cp docs/menu-variety/compare.ts "$audit"
: "${NEXTLY_MENU_VARIETY_RESULTS:=$PWD/menu-variety-audit-results.json}"
export NEXTLY_MENU_VARIETY_RESULTS
(cd frontend; npm test -- src/_mealVarietyCompare.test.ts --reporter=dot)
