# Academy NEX — private editorial guide preview

**Current revision (31.12.2026):** three continuous, free editorial materials, not 15 miniature lessons. The standalone entry is in Profile; the duplicate Academy and recovery prompts on Home are removed. Relevant nutrition/training contextual links open the matching guide and exit returns to the originating screen. Existing frequently asked questions are included inside Academy; nutrition/training/habit context retains targeted return. Profile displays the old standalone FAQ only when the preview Academy is unavailable to preserve existing non-preview functionality. The local synthetic health diary (analyses/supplements) is now under MyData in the Body screen, with unchanged access gates and storage. Existing course IDs and completion/reward records are preserved. Historical lesson API/content remains only for data/old-client compatibility; the current interface never lists lessons, imposes practice gating or shows their progress.

The three guides cover training and adaptation, recovery and signals, and food energy. Each has its own illustrated poster using existing artwork, original UI figures, optional interactive worked examples, sources, one final practical assessment with alternate scenarios (4/5 and all critical questions), and a private badge. First successful assessment per stable course grants 5 diamonds (D+2); all three grant the collection mark only. No personal diary writes, XP, qualifying days, additional reward on retake/revision, paid attempts, compulsory reading timers or health claims. Nutrition optionally shows a calorie-free arithmetic example instead of a calorie calculation.

Mode and reading pointer are local to the authenticated owner; Continue restores reading position or exact active server attempt. Draft choices remain scoped to the current browser tab/session, owner, mode, course, content version and exact server attempt. A stale version or different attempt/account never inherits choices; the server alone verifies questions, grade and reward. No cross-device draft synchronization.

## Run only in an isolated synthetic preview

The feature defaults off. It requires economy preview against a disposable loopback PostgreSQL database ending in _xp_preview or _xp_test. No production account, credentials, public tunnel, or real Telegram bot.

    export DATABASE_URL=postgresql+asyncpg://fitness@127.0.0.1:5432/academy_xp_preview
    export ACADEMY_PREVIEW=1
    bash docs/economy-preview/run-local.sh

Open http://127.0.0.1:5189/?dev=987 (synthetic account; profile onboarding may be needed), then Profile → Академия NEX. A local direct QA route is http://127.0.0.1:5189/?dev=987&open=academy.

## QA

    .venv/bin/python -m pytest -q tests/test_academy.py tests/test_academy_tracks.py tests/test_academy_guides.py
    (cd frontend && npm test && npm run build)

Run browser suite against live local server, Playwright and Chromium. Choose a new pair of synthetic accounts ACADEMY_DEV and ACADEMY_DEV-1:

    ACADEMY_DEV=990 CHROMIUM_PATH=/path/to/chromium ACADEMY_QA_OUT=../academy-guides-final-browser python docs/academy-preview/browser-guides-qa.py

Older browser-qa.py and browser-resume-qa.py are compatibility entry points to this same current suite. The new suite checks three editorial guides, 320/390/430 px light/dark, actual interactive examples, stitched screenshot evidence, reading and exam interruption, account isolation, stale client version/attempt, no lesson gating, safety questions/retry, one-time wallet rewards, Profile entry, removed Home cards, context navigation/return. No tests call external service endpoints or real accounts.

## Release gates

Content remains draft_expert_review_required: sports, medical and nutrition specialist review is mandatory, especially safety cues. Official sources are named inside each guide. Native iPhone/Telegram WebView, slow connection, real account migration, production feature gate and privacy/accessibility review remain required. These materials teach principles, not personalized clinical prescriptions, and no real-world education efficacy has been established.
