#!/usr/bin/env bash
# Run only against an expendable local PostgreSQL database. No Telegram token/payment/AI/network sync.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${DATABASE_URL:?Set local disposable PostgreSQL DATABASE_URL ending in _xp_preview}"
export ECONOMY_V2=1 DEV_AUTH=1 BOT_TOKEN='' OLD_BOT_TOKEN='' BACKUPS=false OFF_SYNC=false
export STARS_TEST_NETWORK=false STARS_TEST_CHECKOUT=false ANTHROPIC_API_KEY='' REQUIRE_LEGAL_DOCUMENTS=false
export OPERATOR_NAME='' OPERATOR_INN='' OPERATOR_ADDRESS='' OPERATOR_EMAIL='' HEALTH_KEY='' PRIVACY_URL='' BOT_USERNAME='' ADMIN_IDS='' SPEECH_MODEL=''
export WEBAPP_URL=http://127.0.0.1:5189
PYTHON="${PYTHON:-.venv/bin/python}"
"$PYTHON" - <<'PY'
from urllib.parse import urlparse
import os
u=urlparse(os.environ["DATABASE_URL"])
assert u.hostname in ("localhost","127.0.0.1","::1") and u.path.endswith("_xp_preview"),"Refusing non-local/non-preview DB"
PY
(cd frontend && npm ci && npm run build)
"$PYTHON" -m backend.seed.import_data
echo "Open http://127.0.0.1:5189/?dev=987 (ordinary synthetic user)."
echo "Keep this terminal open; close it to stop the local server. Never tunnel this dev endpoint."
exec "$PYTHON" -m uvicorn backend.api.main:app --host 127.0.0.1 --port 5189
