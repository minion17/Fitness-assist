"""Release safety checks: pure HTTP contract plus a synthetic restore harness, no real DB or sudo."""
import json
import os
import subprocess
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
RESTORE = ROOT / "scripts" / "restore-initial-db.sh"


@pytest.mark.parametrize("down, status", [(False, 200), (True, 503)])
def test_health_http_readiness(monkeypatch, down, status):
    from backend.api.main import app
    from backend.database.db import get_session

    session = AsyncMock()
    if down:
        session.execute.side_effect = RuntimeError("private connection detail")
    async def override():
        yield session
    monkeypatch.setitem(app.dependency_overrides, get_session, override)

    # Don't start lifespan: this test must make no actual DB or network requests.
    response = TestClient(app).get("/health")
    assert response.status_code == status
    assert response.json()["status"] == ("degraded" if down else "ok")
    assert "private connection detail" not in response.text
    session.execute.assert_awaited_once()


@pytest.mark.parametrize("key", ["", "not-a-fernet-key"])
def test_real_bot_health_key_must_be_valid(monkeypatch, key):
    from backend.core import sealed
    from backend.core.config import settings

    monkeypatch.setattr(settings, "bot_token", "123456:synthetic-token")
    monkeypatch.setattr(settings, "health_key", key)
    with pytest.raises(RuntimeError, match="HEALTH_KEY"):
        sealed.check_startup()


@pytest.mark.parametrize("key", ["", "not-a-fernet-key"])
def test_real_bot_health_write_must_not_store_plaintext(monkeypatch, key):
    from backend.core import sealed
    from backend.core.config import settings

    monkeypatch.setattr(settings, "bot_token", "123456:synthetic-token")
    monkeypatch.setattr(settings, "health_key", key)
    with pytest.raises(RuntimeError, match="HEALTH_KEY"):
        sealed.SealedJSON().process_bind_param({"synthetic": "test"}, None)


def test_local_health_key_compatibility_and_valid_key(monkeypatch):
    from cryptography.fernet import Fernet
    from backend.core import sealed
    from backend.core.config import settings

    monkeypatch.setattr(settings, "bot_token", "")
    monkeypatch.setattr(settings, "dev_auth", True)
    monkeypatch.setattr(settings, "health_key", "")
    sealed.check_startup()
    assert sealed.SealedJSON().process_bind_param({"synthetic": "test"}, None) == {"synthetic": "test"}

    monkeypatch.setattr(settings, "bot_token", "123456:synthetic-token")
    monkeypatch.setattr(settings, "dev_auth", False)
    monkeypatch.setattr(settings, "health_key", Fernet.generate_key().decode())
    sealed.check_startup()
    token = sealed.SealedJSON().process_bind_param({"synthetic": "test"}, None)
    assert sealed.is_sealed(token) and sealed.unseal(token) == {"synthetic": "test"}


def test_api_and_bot_reject_missing_key_before_database_or_network(monkeypatch):
    import asyncio
    from backend.api import main as api
    from backend.bot import main as bot
    from backend.core.config import settings

    monkeypatch.setattr(settings, "bot_token", "123456:synthetic-token")
    monkeypatch.setattr(settings, "health_key", "")
    init_database = AsyncMock(side_effect=AssertionError("database was touched"))
    monkeypatch.setattr(api, "init_db", init_database)

    def unexpected_dispatcher():
        raise AssertionError("bot tried to construct dispatcher before validating health key")

    monkeypatch.setattr(bot, "Dispatcher", unexpected_dispatcher)
    with pytest.raises(RuntimeError, match="HEALTH_KEY"):
        with TestClient(api.app):
            pass
    init_database.assert_not_called()
    with pytest.raises(RuntimeError, match="HEALTH_KEY"):
        asyncio.run(bot.main())


def test_existing_ciphertext_rejects_replaced_key_before_bot_start(monkeypatch):
    import asyncio
    from cryptography.fernet import Fernet
    from backend.core import sealed
    from backend.core.config import settings

    monkeypatch.setattr(settings, "bot_token", "123456:synthetic-token")
    monkeypatch.setattr(settings, "health_key", Fernet.generate_key().decode())
    token = sealed.seal({"synthetic": "test"})
    conn = AsyncMock()
    conn.scalar.side_effect = [token] + [None] * (len(sealed.COLUMNS) - 1)
    asyncio.run(sealed.check_existing_key(conn))

    monkeypatch.setattr(settings, "health_key", Fernet.generate_key().decode())
    conn.scalar.side_effect = [token]
    with pytest.raises(RuntimeError, match="HEALTH_KEY"):
        asyncio.run(sealed.check_existing_key(conn))


@pytest.fixture
def restore_harness(tmp_path):
    """Only subprocess stubs; the script never has access to a real live database."""
    bindir = tmp_path / "bin"
    bindir.mkdir()
    source = tmp_path / "synthetic.dump"
    source.write_bytes(b"synthetic-dump")
    source.chmod(0o600)
    log = tmp_path / "restore.jsonl"

    def stub(name, text):
        p = bindir / name
        p.write_text("#!/usr/bin/env python3\n" + text)
        p.chmod(0o700)

    stub("sudo", "import os, sys\nassert sys.argv[1:3] == ['-u', 'postgres']\nos.execvp(sys.argv[3], sys.argv[3:])\n")
    stub("systemctl", "import os, sys\nassert sys.argv[1:3] == ['is-active', '--quiet']\nsys.exit(0 if sys.argv[-1] == os.environ.get('ACTIVE_SERVICE') else 3)\n")
    stub("psql", """
import os, sys
query = sys.argv[-1]
if 'pg_class' in query:
    print(os.environ.get('DB_OBJECTS', '0'))
elif 'public.users' in query:
    print('0')
else:
    raise RuntimeError('unexpected query')
""")
    stub("pg_restore", """
import json, os, sys
data = sys.stdin.buffer.read()
assert data == b'synthetic-dump'
with open(os.environ['RESTORE_LOG'], 'a') as f:
    f.write(json.dumps(sys.argv[1:]) + '\\n')
if '--list' in sys.argv:
    if os.environ.get('BAD_ARCHIVE') == '1':
        sys.exit(1)
    names = ['users', 'profiles', 'food_logs', 'workout_logs']
    if os.environ.get('MISSING_TABLE') == '1':
        names.pop()
    for n in names:
        print(f'1; 1259 42 TABLE public {n} fitness')
    sys.exit(0)
sys.exit(int(os.environ.get('RESTORE_EXIT', '0')))
""")

    def run(**env):
        result = subprocess.run(
            ["/bin/bash", str(RESTORE), str(source), str(bindir / "pg_restore")],
            env={**os.environ, "PATH": f"{bindir}:{os.environ['PATH']}", "RESTORE_LOG": str(log), **env},
            capture_output=True, text=True,
        )
        calls = [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
        return result, calls
    return run


def test_restore_uses_private_stdin_and_transaction_only(restore_harness):
    result, calls = restore_harness()
    assert result.returncode == 0, result.stderr
    assert calls[0] == ["--list"]
    assert len(calls) == 2
    assert {"--single-transaction", "--exit-on-error", "--no-owner", "--no-acl", "--role=fitness"} <= set(calls[1])
    assert "--clean" not in calls[1]
    assert not any(arg.endswith(".dump") for arg in calls[1])


@pytest.mark.parametrize("env", [
    {"DB_OBJECTS": "1"}, {"ACTIVE_SERVICE": "nextly-api"}, {"ACTIVE_SERVICE": "nextly-bot"},
    {"BAD_ARCHIVE": "1"}, {"MISSING_TABLE": "1"},
])
def test_restore_refuses_existing_or_invalid_database_without_writing(restore_harness, env):
    result, calls = restore_harness(**env)
    assert result.returncode != 0
    assert not any("--single-transaction" in args for args in calls)


def test_restore_fails_on_any_restore_error(restore_harness):
    result, calls = restore_harness(RESTORE_EXIT="1")
    assert result.returncode != 0
    assert len(calls) == 2
