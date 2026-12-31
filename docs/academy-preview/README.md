# Academy NEX — private local preview

This is an isolated review branch, not production. Academy content has NOT passed medical/nutrition/sports expert review. The feature defaults off. It is intentionally unavailable for any database other than an explicitly named loopback PostgreSQL preview/test database also gated by ECONOMY_V2.

Use the existing economy preview launcher with a disposable DB, for example:

    export DATABASE_URL=postgresql+asyncpg://fitness@127.0.0.1:5432/academy_xp_preview
    export ACADEMY_PREVIEW=1
    bash docs/economy-preview/run-local.sh

Keep the server bound to localhost. Do not tunnel it, expose DEV_AUTH, or use real bot credentials. From the same computer, open http://127.0.0.1:5189/?dev=987&open=academy. For ordinary navigation use http://127.0.0.1:5189/?dev=987 and select Академия NEX on Home. The course-specific entry buttons under food, workout training and recovery preserve the originating view when closed.

The synthetic account must be onboarded through profile setup if needed. No health consent is necessary for educational content. Completing an optional example never records health entries, auto-writes the diary, or adjusts training/nutrition plans. Academy uses the same server-authoritative economy and local-day timezone as the existing preview, with 5 diamonds per stable course, spendable after D+2. No additional XP, qualified day or recurring reward. All three courses add only a collection sign.

## QA

Run API tests with an expendable loopback PostgreSQL DB ending in _xp_test:

    .venv/bin/python -m pytest -q tests/test_academy.py tests/test_academy_tracks.py
    (cd frontend && npm test && npm run build)

The local browser acceptance script requires a Playwright installation and Chromium executable. Use a fresh synthetic account id (1–1000) not already completed, specify executable and output directory:

    ACADEMY_DEV=988 CHROMIUM_PATH=/path/to/chromium ACADEMY_QA_OUT=../academy-browser-final python docs/academy-preview/browser-qa.py

No release, payment, real Telegram auth, or real-device WebView verification is performed by this script.
