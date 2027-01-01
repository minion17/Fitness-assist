"""Fail-closed guards for the synthetic release rehearsal. No live services."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import socket
import shutil
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('release_rehearsal', ROOT / 'scripts/release_rehearsal.py')
rr = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(rr)


def git(repo, *args):
    return subprocess.check_output(['git', '-C', str(repo), *args], text=True).strip()


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / 'source'
    root.mkdir()
    git(root, 'init', '-q')
    git(root, 'config', 'user.name', 'synthetic')
    git(root, 'config', 'user.email', 'synthetic@example.invalid')
    git(root, 'remote', 'add', 'origin', rr.EXPECTED_ORIGIN)
    (root / 'frontend').mkdir()
    (root / 'frontend/package-lock.json').write_text('{}')
    (root / '.gitignore').write_text('.env\n')
    git(root, 'add', '.')
    git(root, 'commit', '-qm', 'base')
    base = git(root, 'rev-parse', 'HEAD')
    (root / 'README.md').write_text('Synthetic candidate')
    git(root, 'add', '.')
    git(root, 'commit', '-qm', 'candidate')
    a = argparse.Namespace(repo=root, base=base, candidate=git(root, 'rev-parse', 'HEAD'),
                           tree=git(root, 'rev-parse', 'HEAD^{tree}'),
                           lock_sha=hashlib.sha256(b'{}').hexdigest(), out=tmp_path / 'output',
                           confirm='SYNTHETIC-ONLY', pg_port=55498, api_port=51898)
    return a


def test_source_guard_exact_and_clean(repo):
    assert rr.validate_source(repo)['candidate'] == repo.candidate
    assert not repo.out.exists()


@pytest.mark.parametrize('bad', ['origin', 'candidate', 'tree', 'base', 'lock', 'dirty', 'env', 'wrong-out', 'existing-out', 'confirm', 'port'])
def test_guard_refuses_without_creating_output(repo, bad):
    if bad == 'origin':
        git(repo.repo, 'remote', 'set-url', 'origin', 'https://github.com/wrong/repo.git')
    elif bad == 'candidate':
        repo.candidate = repo.base
    elif bad == 'tree':
        repo.tree = '0' * 40
    elif bad == 'base':
        repo.base = '1' * 40
    elif bad == 'lock':
        repo.lock_sha = '0' * 64
    elif bad == 'dirty':
        (repo.repo / 'README.md').write_text('dirty')
    elif bad == 'env':
        (repo.repo / '.env').write_text('BOT_TOKEN=synthetic_not_real')
    elif bad == 'wrong-out':
        repo.out = repo.repo / 'nested'
    elif bad == 'existing-out':
        repo.out.mkdir()
    elif bad == 'confirm':
        repo.confirm = 'yes'
    elif bad == 'port':
        repo.pg_port = 5432
    existed_before = repo.out.exists()
    with pytest.raises(rr.GateError):
        rr.validate_source(repo)
    assert repo.out.exists() == existed_before


@pytest.mark.parametrize('key', ['BOT_TOKEN','OLD_BOT_TOKEN','ANTHROPIC_API_KEY','DATABASE_URL','HEALTH_KEY'])
def test_runtime_environment_isolated(monkeypatch, tmp_path, key):
    monkeypatch.setenv(key, 'outside-configuration-must-not-leak')
    e = rr.runtime_env(tmp_path, 55498, 'nextly_rehearsal')
    assert e.get(key) != 'outside-configuration-must-not-leak'
    assert e['DATABASE_URL'] == 'postgresql+asyncpg://nextly_probe@127.0.0.1:55498/nextly_rehearsal'
    for key in ('DEV_AUTH','ECONOMY_V2','ACADEMY_PREVIEW','STARS_TEST_NETWORK','STARS_TEST_CHECKOUT','BACKUPS','OFF_SYNC'):
        assert e[key] == 'false'
    assert e['BOT_TOKEN'] == e['OLD_BOT_TOKEN'] == e['ANTHROPIC_API_KEY'] == ''
    assert e['HOME'] == str(tmp_path)


@pytest.mark.parametrize('verified,writers,counts,activation_history,expected', [
 (True,False,{'reward_accounts':0,'reward_ledger':0,'reward_purchases':0},'never','PRE_ACTIVATION_REVIEW_ONLY'),
 (False,False,{'reward_accounts':0,'reward_ledger':0,'reward_purchases':0},'never','NO_GO'),
 (True,True,{'reward_accounts':0,'reward_ledger':0,'reward_purchases':0},'never','ROLL_FORWARD_ONLY'),
 (True,False,{'reward_accounts':1,'reward_ledger':0,'reward_purchases':0},'never','ROLL_FORWARD_ONLY'),
 (True,False,{'reward_accounts':0,'reward_ledger':1,'reward_purchases':0},'never','ROLL_FORWARD_ONLY'),
 (True,False,{'reward_accounts':0,'reward_ledger':0,'reward_purchases':1},'never','ROLL_FORWARD_ONLY'),
 (True,False,None,'never','NO_GO'),
 (True,False,{'reward_accounts':0,'reward_ledger':0},'never','NO_GO'),
 (True,False,{'reward_accounts':0,'reward_ledger':0,'reward_purchases':0},'unknown','NO_GO'),
 (True,False,{'reward_accounts':0,'reward_ledger':0,'reward_purchases':0},'activated','ROLL_FORWARD_ONLY'),
])
def test_rollback_policy(verified,writers,counts,activation_history,expected):
    assert rr.rollback_policy(backup_verified=verified, writers_admitted=writers, counts=counts,
                              activation_history=activation_history) == expected


def test_archive_missing_empty_and_tampered(tmp_path):
    p = tmp_path/'copy.dump'
    with pytest.raises(rr.GateError): rr.verify_archive_bytes(p)
    p.write_bytes(b'')
    with pytest.raises(rr.GateError): rr.verify_archive_bytes(p)
    p.write_bytes(b'PGDMP synthetic')
    h=rr.verify_archive_bytes(p)
    p.write_bytes(b'PGDMP altered')
    with pytest.raises(rr.GateError): rr.verify_archive_bytes(p,h)


def test_bad_health_never_accepted():
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(503); self.end_headers(); self.wfile.write(b'{"status":"degraded"}')
        def log_message(self,*args): pass
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    class Proc:
        def poll(self): return None
    try:
        with pytest.raises(rr.GateError): rr.await_health(server.server_port,Proc(),max_seconds=.1)
    finally:
        server.shutdown();server.server_close();thread.join()


def test_health_payload_and_status_must_both_match():
    assert rr.health_response(200, b'{"status":"ok","database":"ok"}')
    assert not rr.health_response(200, b'{"status":"ok","database":"unavailable"}')
    assert not rr.health_response(503, b'{"status":"ok","database":"ok"}')
    assert not rr.health_response(200,b'not json')


def test_catalog_ids_preserved_or_failure():
    before={'products':[[1,'apple']], 'exercises':[[1,None],[2,'stable']], 'programs':[[1,'A']]}
    after={'products':[[1,'apple'],[2,'pear']], 'exercises':[[1,'enriched'],[2,'stable'],[3,'new']], 'programs':[[1,'A']]}
    assert rr.catalog_delta(before,after)=={'products':1,'exercises':1,'programs':0}
    after['exercises'][1]=[2,'wrong']
    with pytest.raises(rr.GateError): rr.catalog_delta(before,after)
    after['exercises']=[[2,'stable']]
    with pytest.raises(rr.GateError): rr.catalog_delta(before,after)


def test_runtime_refuses_production_named_database(tmp_path):
    with pytest.raises(rr.GateError): rr.runtime_env(tmp_path,55498,'fitness')
    with pytest.raises(rr.GateError): rr.runtime_env(tmp_path,5432,'nextly_rehearsal')


def test_catalog_rejects_duplicate_source_id():
    before={'products':[], 'exercises':[[1,'stable']], 'programs':[]}
    after={'products':[], 'exercises':[[1,'stable'],[2,'stable']], 'programs':[]}
    with pytest.raises(rr.GateError): rr.catalog_delta(before,after)


def test_artifact_manifest_requires_actual_asset(tmp_path):
    dist=tmp_path/'dist'; (dist/'.vite').mkdir(parents=True)
    (dist/'index.html').write_text('<html/>'); (dist/'.vite/manifest.json').write_text(json.dumps({'index.html':{'file':'assets/main.js'}}))
    with pytest.raises(rr.GateError): rr.artifact_manifest(dist)
    (dist/'assets').mkdir();(dist/'assets/main.js').write_text('console.log(1)')
    f=rr.artifact_manifest(dist)
    assert f['assets/main.js']['sha256']==hashlib.sha256(b'console.log(1)').hexdigest()
    (dist/'assets/main.js').unlink(); (dist/'assets/main.js').symlink_to(tmp_path/'private')
    (tmp_path/'private').write_text('synthetic')
    with pytest.raises(rr.GateError): rr.artifact_manifest(dist)


def test_port_guard_live_listener_and_clean_restart():
    # Match Uvicorn's TCP reuse behavior, without permitting two live listeners.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        listener.bind(('127.0.0.1', 0)); listener.listen()
        port = listener.getsockname()[1]
        with pytest.raises(rr.GateError):
            rr.check_free(port)
        with socket.create_connection(('127.0.0.1', port)) as client:
            connection, _ = listener.accept()
            connection.close()  # server is active closer -> TIME_WAIT
            assert client.recv(1) == b''
    rr.check_free(port)
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as replacement:
        replacement.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        replacement.bind(('127.0.0.1', port)); replacement.listen()
        with pytest.raises(rr.GateError):
            rr.check_free(port)


def test_explicit_pg_bin_used_by_backend_subprocesses(tmp_path):
    tools = tmp_path / 'approved-pg16'; tools.mkdir()
    restore = tools / 'pg_restore'; restore.write_text('#!/bin/sh\nexit 0\n'); restore.chmod(0o700)
    data = tmp_path / 'work'; data.mkdir()
    args = argparse.Namespace(pg_bin=tools, pg_lib=None, pg_port=55498)
    rehearsal = rr.Rehearsal(args, data, {})
    rehearsal.guard_cluster = lambda: None  # unit test of env, not a bypass in production code
    env = rehearsal.env('nextly_rehearsal_xp_test')
    assert env['PATH'].split(os.pathsep)[0] == str(tools)
    assert shutil.which('pg_restore', path=env['PATH']) == str(restore)
    assert env['PG_DUMP'] == str(tools / 'pg_dump')
