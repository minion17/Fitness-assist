# Recipe book: editorial and visual pass, 29 December 2026

Base: 6526f1785b1db735652994a21342978f30597fcc. Isolated review work; no production changes.

## Interface

Collapsed by default: “Как приготовить” with a numbered-step count and chevron. Click/keyboard toggles the complete recipe; another recipe resets disclosure. Ingredients, quantities, portion scaling, nutrition and photo viewer remain independent. Steps use 15 px with 1.65 line height (previous mobile rule 12 px/1.5), numbered stylized markers and restrained theme accents. The multi-portion reminder remains visible under steps when applicable.

All eight dish-type categories remain. On results only, two lightweight native-select controls combine independently with category/search and reset. Calories classify the displayed rounded one-portion value: <300, 300–500 inclusive, >500 kcal. Composition filter is ingredient-tag based, not dietary certification. Known animal collagen excludes the recipe from “Без мяса и рыбы” (not labelled vegetarian). Ready-made products and cheeses retain an explicit label-check caveat.

| Composition | <300 | 300–500 | >500 | Total |
|---|---:|---:|---:|---:|
| Any | 112 | 233 | 150 | 495 |
| Meat/poultry | 11 | 89 | 81 | 181 |
| Fish/seafood | 13 | 27 | 28 | 68 |
| Without meat/fish or known animal collagen | 87 | 116 | 42 | 245 |

One mixed chicken/shrimp paella overlaps meat and seafood. Two recipes with collagen-containing Irbit yogurt are not assigned to any of the three composition filters; both remain discoverable via “Любой состав”. The filter does not certify vegetarian/vegan status or absence of cross-contact.

## Editorial audit

All 495 source instruction records (1519 final numbered, non-empty, consecutive steps) were read and checked against the catalog structure, with targeted ingredient-list review of identified ambiguities. 156 instruction strings changed, 339 retained. Reviewed all 37 weighing prompts, 19 “миска” contexts, 18 “пробей” contexts, common jargon, unverified dietary/health/portion commentary and preparation sequence. Serving replaced with plates, deep plates or suitable cups; a mixing vessel remains when preparation requires it. Cooked-state references retained. Fixed missing return of chicken to rice/egg soup, whole egg versus half in sorrel soup, missing garnish preparation, and incorrectly interchangeable dry/canned bean instruction. Replaced misleading fixed liver cooking/color guarantees with doneness wording. Original time estimates remain guidance.

Independent comparison against base: same recipe IDs, names, meal types, ingredient IDs, gram amounts, duration, inferred appliance requirements, nutrition source, swap groups and purchase weight basis. SHA256 of all non-instruction recipe tuples (UTF-8 JSON, Python ensure_ascii=False): 6352d95018cc1a83963f044a675c30663dac11b5b3d265e3cf958d0253a61c09. Recipe contract refresh changes only 156 instruction hashes, mutation fixtures have 20 changed values, all instructions fields. Exact previous instruction SHA256 allowlist preserves pre-existing stored/cached versioned plans while rejecting altered, unrecognized recipe text; server tests cover compatibility and rejection. The old snapshot fixture remains unchanged.

This is editorial and technical QA, not independent professional culinary/clinical validation or cooking trial. Remaining specialist review: cooking time/temperature given variable equipment, thickness and raw/cooked yields; ready-product labels, frozen berry handling, egg doneness and variable serving sizes. No substitutions to macros or ingredient amounts are silently inferred.

## Verification

Test-first reproduction for disclosure and filters. All 495 source records validated independently for metadata preservation, positive quantities, sequential steps, ingredient existence and SHA256 agreement. Original saved snapshots and regenerated mutation fixtures tested by the independent backend validator. Chromium harness (real RecipeBook plus project styles, 320/390/430 px and 844 px height) verified controls, expansion, 15 px steps, no horizontal page overflow or errors. TypeScript/Vite build and lint; warnings on existing large chunks and older components remain. Physical Telegram mobile device remains untested.
