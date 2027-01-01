#!/usr/bin/env python3
"""Fail-closed NEXTLY release rehearsal. Synthetic, newly created local cluster only.

Never takes a DATABASE_URL, production service name, secrets, or live backup.
Does not deploy, change systemd/Caddy, or apply a downgrade. Evidence is not approval.
"""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import socket
import subprocess as sp
import sys
import time
import urllib.error
import urllib.request
from urllib.parse import urlencode

EXPECTED_ORIGIN = 'https://github.com/minion17/Fitness-assist.git'
SYNTHETIC_SIGNING_TOKEN = '123456:RELEASE-REHEARSAL-FAKE-DO-NOT-USE'
TEST_KEY = 'dGVzdC1rZXktdGVzdC1rZXktdGVzdC1rZXktMTIzNDU='
DB, RESTORE_DB, TEST_DB = 'nextly_rehearsal', 'nextly_rehearsal_restore', 'nextly_rehearsal_xp_test'
PG_USER = 'nextly_probe'
SAFE_DBS = {DB, RESTORE_DB, TEST_DB, 'postgres'}
ROLLBACK_TABLES = ('reward_accounts', 'reward_ledger', 'reward_purchases')
CHECK_TABLES = ('users', 'profiles', 'food_logs', 'workout_logs', 'workout_sets', 'exercises')


class GateError(RuntimeError):
    pass


def require(condition, message):
    if not condition:
        raise GateError(message)


def run(cmd, *, cwd=None, env=None, capture=True, timeout=900):
    try:
        result = sp.run([str(x) for x in cmd], cwd=cwd, env=env, check=True,
                        stdout=sp.PIPE if capture else None,
                        stderr=sp.PIPE if capture else None, timeout=timeout)
    except (OSError, sp.CalledProcessError, sp.TimeoutExpired) as exc:
        # Never emit subprocess environment, credentials, or raw command inputs.
        raise GateError(f'{Path(str(cmd[0])).name} failed ({getattr(exc,"returncode",None) or type(exc).__name__})') from exc
    return result.stdout or b''


def git(repo, *args):
    return run(['git','-C',repo,*args],env=git_env()).decode().strip()


def git_env():
    # Ignore inherited Git worktree/index/config overrides (operator machines may have them).
    return {'PATH':os.environ.get('PATH','/usr/bin:/bin'),'LANG':'C.UTF-8','GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':os.devnull,'GIT_TERMINAL_PROMPT':'0'}


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def validate_port(port):
    require(isinstance(port,int) and 1024 < port < 65536 and port != 5432,
            'Explicit isolated non-default loopback port required')


def validate_source(args):
    """No writes before these checks. Exact HEAD plus lock hash pins inputs."""
    require(args.confirm == 'SYNTHETIC-ONLY', 'Explicit SYNTHETIC-ONLY confirmation required')
    repo, out = Path(args.repo).resolve(), Path(args.out).resolve()
    require(repo.is_dir() and Path(git(repo,'rev-parse','--show-toplevel')).resolve() == repo,
            'Not the root of a Git checkout')
    require(git(repo,'remote','get-url','origin') in {EXPECTED_ORIGIN, EXPECTED_ORIGIN[:-4]},
            'Unexpected repository origin')
    require(not (repo/'.env').exists() and not (repo/'.env').is_symlink(), 'Refusing a checkout with .env')
    require(not git(repo,'status','--porcelain','--untracked-files=normal'), 'Dirty checkout')
    for value, n in ((args.candidate,40),(args.tree,40),(args.base,40),(args.lock_sha,64)):
        require(isinstance(value,str) and re.fullmatch(r'[0-9a-f]{'+str(n)+'}',value), 'Supply full lowercase exact object/hash')
    require(git(repo,'rev-parse','HEAD') == args.candidate, 'Candidate HEAD mismatch')
    require(git(repo,'rev-parse','HEAD^{tree}') == args.tree, 'Candidate tree mismatch')
    require(git(repo,'rev-parse',args.base+'^{commit}') == args.base, 'Base not a commit')
    git(repo,'merge-base','--is-ancestor',args.base,args.candidate)
    git(repo,'diff','--check',args.base+'..'+args.candidate)
    for path in git(repo,'diff','--name-only',args.base+'..'+args.candidate).splitlines():
        if path != '.env.example':
            require(not re.search(r'(^|/)\.env($|\.)|\.(pem|key|dump|sqlite|db)$', path, re.I),
                    'Candidate contains suspicious configuration/data path')
    lock = repo/'frontend/package-lock.json'
    require(lock.is_file() and not lock.is_symlink() and sha256(lock) == args.lock_sha, 'Lockfile missing, symlink, or hash mismatch')
    require(not out.exists() and not Path(args.out).is_symlink() and out.parent.is_dir()
            and out != repo and repo not in out.parents, 'Use a fresh output directory outside source checkout')
    validate_port(args.pg_port); validate_port(args.api_port)
    require(args.pg_port != args.api_port, 'Distinct PG and API ports required')
    return {'candidate':args.candidate,'tree':args.tree,'base':args.base,'lock_sha256':args.lock_sha}


def check_free(port):
    validate_port(port)
    with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as sock:
        # Uvicorn allows rebinding released TCP ports in TIME_WAIT. SO_REUSEADDR
        # does not permit a second live listener on Linux; never set SO_REUSEPORT.
        sock.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
        try: sock.bind(('127.0.0.1',port))
        except OSError as exc: raise GateError('Requested loopback port already in use') from exc


def runtime_env(home, port, db):
    validate_port(port)
    require(db in SAFE_DBS,'Refusing unknown database')
    # Deliberately do not inherit application/AI/Telegram/payment credentials, .env,
    # PG options, PYTHONPATH, proxy settings, user HOME, shell startup scripts.
    e={'PATH':os.environ.get('PATH','/usr/bin:/bin'),'HOME':str(home),'LANG':'C.UTF-8','LC_ALL':'C.UTF-8',
       'TZ':'UTC','PYTHONDONTWRITEBYTECODE':'1','DATABASE_URL':f'postgresql+asyncpg://{PG_USER}@127.0.0.1:{port}/{db}',
       'WEBAPP_URL':'https://nextly-release-rehearsal.invalid','BOT_TOKEN':'','OLD_BOT_TOKEN':'','BOT_PROXY':'',
       'ANTHROPIC_API_KEY':'','ADMIN_IDS':'','DEV_AUTH':'false','ECONOMY_V2':'false','ACADEMY_PREVIEW':'false',
       'STARS_TEST_NETWORK':'false','STARS_TEST_CHECKOUT':'false','STARS_TEST_USERS':'','STARS_MONTHLY_PRICE':'0',
       'STARS_YEARLY_PRICE':'0','BACKUPS':'false','OFF_SYNC':'false','SPEECH_MODEL':'','HEALTH_KEY':TEST_KEY,
       'REQUIRE_LEGAL_DOCUMENTS':'false','CORS_ORIGINS':'https://nextly-release-rehearsal.invalid'}
    return e


def build_env(home):
    # npm ci may need the executor's network proxy/CA, but never inherit auth tokens.
    e={k:v for k,v in os.environ.items() if k in ('PATH','HTTP_PROXY','HTTPS_PROXY','NO_PROXY','http_proxy','https_proxy','no_proxy','ALL_PROXY','all_proxy','SSL_CERT_FILE','NODE_EXTRA_CA_CERTS')}
    e.update(HOME=str(home),LANG='C.UTF-8',LC_ALL='C.UTF-8',NPM_CONFIG_CACHE=str(home/'npm-cache'),NPM_CONFIG_AUDIT='false',NPM_CONFIG_FUND='false')
    return e


def verify_archive_bytes(path, expected=None):
    p=Path(path)
    require(p.is_file() and not p.is_symlink() and p.stat().st_size>5,'Backup absent, empty, or symlinked')
    with p.open('rb') as f: require(f.read(5)==b'PGDMP','Not a PostgreSQL custom archive')
    h=sha256(p)
    require(expected is None or h==expected,'Backup hash mismatch')
    return h


def rollback_policy(*, backup_verified, writers_admitted, counts, activation_history):
    """A recommendation only; no binary switch or database restore is performed.

    Never assume absence of activation from an empty table alone. An actual
    operator needs external activation history and must reconcile financial ledgers.
    """
    if (not backup_verified or activation_history not in ('never','activated') or not isinstance(counts,dict)
            or set(counts)!=set(ROLLBACK_TABLES) or any(type(v) is not int or v<0 for v in counts.values())):
        return 'NO_GO'
    if activation_history=='activated' or writers_admitted or any(counts.values()): return 'ROLL_FORWARD_ONLY'
    return 'PRE_ACTIVATION_REVIEW_ONLY'


def artifact_manifest(dist):
    require(dist.is_dir() and not dist.is_symlink(),'Missing built frontend')
    index=dist/'index.html'; manifest=dist/'.vite/manifest.json'
    require(index.is_file() and manifest.is_file() and index.stat().st_size>0 and manifest.stat().st_size>0,'Missing frontend entry/manifest')
    entries=json.loads(manifest.read_text());require(isinstance(entries,dict) and bool(entries),'Empty Vite manifest')
    refs=set()
    for entry in entries.values():
        require(isinstance(entry,dict) and isinstance(entry.get('file'),str),'Invalid Vite manifest entry')
        refs.add(entry['file']);refs.update(entry.get('css',[]));refs.update(entry.get('assets',[]))
    for ref in refs:
        p=dist/ref;require(not Path(ref).is_absolute() and dist.resolve() in p.resolve().parents and p.is_file(),'Missing or external asset reference')
    files={}
    for f in sorted(dist.rglob('*')):
        require(not f.is_symlink(),'Symlink in built artifact')
        if f.is_file():files[f.relative_to(dist).as_posix()]={'bytes':f.stat().st_size,'sha256':sha256(f)}
    return files


def health_response(status, data):
    try: return status==200 and json.loads(data)=={'status':'ok','database':'ok'}
    except (ValueError,TypeError): return False


def http_request(port, path, *, method='GET', headers=None, body=None):
    req=urllib.request.Request(f'http://127.0.0.1:{port}{path}',data=body,headers=headers or {},method=method)
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs): return None
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
    try:
        with opener.open(req,timeout=2) as res: return res.status,res.read(),dict(res.headers)
    except urllib.error.HTTPError as res:
        return res.code,res.read(),dict(res.headers)


def synthetic_headers():
    fields={'auth_date':str(int(time.time())),'user':json.dumps({'id':710000001,'first_name':'Synthetic release A'})}
    key=hmac.new(b'WebAppData',SYNTHETIC_SIGNING_TOKEN.encode(),hashlib.sha256).digest()
    fields['hash']=hmac.new(key,'\n'.join(f'{k}={v}' for k,v in sorted(fields.items())).encode(),hashlib.sha256).hexdigest()
    return {'Authorization':'tma '+urlencode(fields),'Content-Type':'application/json','X-Timezone':'UTC'}


def await_health(port, proc, max_seconds=90):
    deadline=time.monotonic()+max_seconds
    while time.monotonic()<deadline:
        require(proc.poll() is None,'API process exited before readiness')
        try:
            status, body, _=http_request(port,'/health')
            if health_response(status,body):
                require(proc.poll() is None,'API process exited at readiness')
                return
        except (OSError,TimeoutError,urllib.error.URLError): pass
        time.sleep(min(.25,max(0,deadline-time.monotonic())))
    raise GateError('API did not return HTTP 200 /health with database=ok')


def catalog_delta(before, after):
    delta={}
    for table in ('products','exercises','programs'):
        old,new={row[0]:row[1:] for row in before[table]},{row[0]:row[1:] for row in after[table]}
        require(len(old)==len(before[table]) and len(new)==len(after[table]), 'Duplicate catalog id')
        require(set(old)<=set(new),'Catalog removed existing IDs: '+table)
        for i,ident in old.items():
            # Null old source_id may be enriched by a translation migration.
            if table=='exercises' and ident==[None]: continue
            require(new[i]==ident,'Catalog changed stable identity: '+table)
        if table=='exercises':
            old_ids=Counter(x[0] for x in old.values() if x[0] is not None)
            new_ids=Counter(x[0] for x in new.values() if x[0] is not None)
            require(all(n <= max(1,old_ids[k]) for k,n in new_ids.items()),'Seed duplicated a stable exercise source_id')
        delta[table]=len(set(new)-set(old))
    return delta


FIXTURE=r'''
import asyncio
from datetime import date
from sqlalchemy import select
from backend.database.db import SessionLocal,engine
from backend.database.models import User,Profile,MealPreferences,Product,Exercise,FoodLog,WorkoutLog,WorkoutSet,WaterIntake
async def main():
    async with SessionLocal() as s:
        a=User(telegram_id=710000001,first_name='Synthetic release A',xp=1000,xp_spent=300,level=6)
        b=User(telegram_id=710000002,first_name='Synthetic release B')
        s.add_all([a,b]); await s.flush()
        for u in (a,b): s.add(Profile(user_id=u.id,sex='male',birth_year=1994,height_cm=180,weight_kg=82,activity='moderate',goal='maintenance',allergies=['synthetic-nuts']))
        s.add(MealPreferences(user_id=a.id,days=7,goal='maintenance',allergies='synthetic-restriction',liked='synthetic-like',disliked=''))
        product=await s.scalar(select(Product.id).order_by(Product.id).limit(1))
        exercise=await s.scalar(select(Exercise.id).order_by(Exercise.id).limit(1))
        assert product and exercise
        s.add(FoodLog(user_id=a.id,product_id=product,amount_g=100,meal_type='breakfast'))
        s.add(WaterIntake(user_id=a.id,day=date(2026,1,1),ml=250))
        workout=WorkoutLog(user_id=a.id,title='Synthetic historical workout');s.add(workout);await s.flush()
        s.add(WorkoutSet(workout_log_id=workout.id,exercise_id=exercise,set_number=1,reps=8,weight_kg=10));await s.commit()
    await engine.dispose()
asyncio.run(main())
'''
DECRYPT=r'''
import asyncio
from sqlalchemy import select
from backend.database.db import SessionLocal,engine
from backend.database.models import Profile
async def main():
    async with SessionLocal() as s:
        profiles=list(await s.scalars(select(Profile).order_by(Profile.user_id)))
        assert len(profiles)==2 and all(p.allergies==['synthetic-nuts'] for p in profiles)
    await engine.dispose()
asyncio.run(main())
'''
SEED=r'''
import asyncio,json
from backend.seed.import_data import run
from backend.database.db import engine
async def main():
    print('REHEARSAL_SEED '+json.dumps(await run(),sort_keys=True));await engine.dispose()
asyncio.run(main())
'''


class Rehearsal:
    def __init__(self,args,out,evidence):
        self.a=args;self.out=out;self.evidence=evidence
        self.home=out/'home';self.home.mkdir(mode=0o700)
        self.data=out/'pgdata'; self.pg_started=False;self.api=None; self.api_log=None
        self.old=out/'old';self.new=out/'candidate'
        self.pgenv={'HOME':str(self.home),'PATH':os.environ.get('PATH','/usr/bin:/bin'),'LC_ALL':'C.UTF-8','LANG':'C.UTF-8','TZ':'UTC'}
        if args.pg_lib: self.pgenv['LD_LIBRARY_PATH']=str(args.pg_lib)

    def step(self,name):
        self.evidence['steps'].append(name);print(name,flush=True)
        self.write('progress.json',self.evidence)

    def write(self,name,data):
        (self.out/name).write_text(json.dumps(data,ensure_ascii=False,indent=2,sort_keys=True)+'\n')

    def logrun(self,name,cmd,*,cwd=None,env=None,timeout=1200):
        try:
            with (self.out/(name+'.log')).open('wb') as f:
                sp.run([str(x) for x in cmd],cwd=cwd,env=env,stdout=f,stderr=sp.STDOUT,check=True,timeout=timeout)
        except (OSError,sp.SubprocessError) as exc:
            raise GateError(f'{name} failed; see synthetic log') from exc

    def pg(self,name,*args): return run([self.a.pg_bin/name,*args],env=self.pgenv,timeout=600)

    def psql_raw(self,db,sql):
        require(db in SAFE_DBS,'Unknown database')
        return self.pg('psql','-X','--no-password','-v','ON_ERROR_STOP=1','-qAt','-h','127.0.0.1','-p',self.a.pg_port,'-U',PG_USER,'-d',db,'-c',sql).decode().strip()

    def guard_cluster(self):
        require(self.pg_started and Path(self.psql_raw('postgres','SHOW data_directory')).resolve()==self.data.resolve(),'Wrong PostgreSQL cluster; refused')
        require(self.psql_raw('postgres','SHOW port')==str(self.a.pg_port),'Wrong PostgreSQL port; refused')

    def sql(self,db,sql): self.guard_cluster();return self.psql_raw(db,sql)

    def create_db(self,db):
        require(db in SAFE_DBS-{'postgres'},'Unrecognized scratch database')
        require(self.sql('postgres',f"SELECT count(*) FROM pg_database WHERE datname='{db}'")=='0','Scratch DB already exists')
        self.sql('postgres','CREATE DATABASE '+db)

    def empty(self,db):
        require(self.sql(db,"SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'")=='0','Target scratch database not empty')

    def clone(self,path,commit):
        run(['git','clone','-q','--no-hardlinks','--no-checkout',self.a.repo,path],env=git_env())
        run(['git','-C',path,'checkout','--detach','-q',commit],env=git_env());require(git(path,'rev-parse','HEAD')==commit,'Clone commit mismatch')
        require(not (path/'.env').exists(),'Unexpected env in cloned source')

    def env(self,db):
        self.guard_cluster();e=runtime_env(self.home,self.a.pg_port,db);e['PG_DUMP']=str(self.a.pg_bin/'pg_dump')
        # Backend and integration tests also launch pg_restore by executable name.
        # Resolve all matching client tools from the validated --pg-bin first.
        e['PATH']=str(self.a.pg_bin)+os.pathsep+e['PATH']
        if self.a.pg_lib:e['LD_LIBRARY_PATH']=str(self.a.pg_lib)
        return e

    def python(self,path,db,code): return run([self.a.python,'-c',code],cwd=path,env=self.env(db),timeout=1200).decode()

    def seed(self,path,db):
        output=self.python(path,db,SEED)
        lines=[l for l in output.splitlines() if l.startswith('REHEARSAL_SEED ')]
        require(len(lines)==1,'No trusted seed result')
        result=json.loads(lines[0].removeprefix('REHEARSAL_SEED '))
        require(set(result)=={'products','exercises','programs'} and all(type(v) is int and v>=0 for v in result.values()),'Invalid seed result')
        return result

    def start_api(self,path,db,name,*,gate_probe=False):
        require(self.api is None,'Old test API still runs')
        check_free(self.a.api_port)
        self.api_log=(self.out/(name+'.log')).open('wb')
        env=self.env(db)
        if gate_probe:
            # Synthetic signing token only, never a Telegram credential. All payment/network flags remain off.
            require(path==self.new and db==DB,'Signed negative gate restricted to candidate synthetic API')
            env['BOT_TOKEN']=SYNTHETIC_SIGNING_TOKEN
        self.api=sp.Popen([str(self.a.python),'-m','uvicorn','backend.api.main:app','--host','127.0.0.1','--port',str(self.a.api_port),'--no-access-log'],cwd=path,env=env,stdout=self.api_log,stderr=sp.STDOUT)
        await_health(self.a.api_port,self.api)

    def stop_api(self):
        if self.api is not None:
            if self.api.poll() is None:
                self.api.terminate()
                try:self.api.wait(timeout=20)
                except sp.TimeoutExpired:self.api.kill();self.api.wait(timeout=5)
            self.api=None
        if self.api_log is not None:self.api_log.close();self.api_log=None

    def quiescent(self,db):
        require(self.api is None,'API must be stopped before backup / migration')
        # There is no bot in this rehearsal: the only app writer is started above.
        require(self.sql('postgres',f"SELECT count(*) FROM pg_stat_activity WHERE datname='{db}' AND backend_type='client backend'")=='0','Scratch DB still has a writer/client; refused')

    def fingerprint(self,db):
        names=self.sql(db,"SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name").splitlines()
        require(all(t in names for t in CHECK_TABLES),'Required table missing')
        result={}
        for t in names:
            require(re.fullmatch(r'[a-z_][a-z0-9_]*',t),'Unexpected synthetic table identifier')
            rows=self.sql(db,f'SELECT row_to_json(t)::text FROM public.{t} t ORDER BY 1')
            result[t]={'count':int(self.sql(db,f'SELECT count(*) FROM public.{t}')),'sha256':hashlib.sha256(rows.encode()).hexdigest()}
        return result

    def sequences(self,db):
        names=self.sql(db,"SELECT sequencename FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename").splitlines()
        result={}
        for name in names:
            require(re.fullmatch(r'[a-z_][a-z0-9_]*',name),'Unexpected sequence identifier')
            result[name]=self.sql(db,f'SELECT last_value,is_called FROM public.{name}')
        return result

    def catalog_hashes(self,db):
        return {t:hashlib.sha256(self.sql(db,f'SELECT row_to_json(t)::text FROM public.{t} t ORDER BY 1').encode()).hexdigest()
                for t in ('products','exercises','programs','program_days','program_exercises')}

    def catalog(self,db):
        queries={'products':'id,name,brand','exercises':'id,source_id','programs':'id,name'}
        result={}
        for table,cols in queries.items():
            result[table]=json.loads(self.sql(db,f"SELECT coalesce(json_agg(json_build_array({cols}) ORDER BY id),'[]') FROM {table} WHERE owner_user_id IS NULL"))
        return result

    def fixture_identity(self,db):
        queries={
            'users':'SELECT id,telegram_id,xp,xp_spent,level FROM users ORDER BY id',
            'profiles':'SELECT user_id,weight_kg,allergies FROM profiles ORDER BY user_id',
            'meal_preferences':'SELECT user_id,days,allergies,liked,disliked FROM meal_preferences ORDER BY user_id',
            'food_logs':'SELECT id,user_id,product_id,amount_g,meal_type,logged_at,nutrition_snapshot FROM food_logs ORDER BY id',
            'water':'SELECT id,user_id,day,ml FROM water_intake ORDER BY id',
            'workout_logs':'SELECT id,user_id,program_day_id,title,started_at FROM workout_logs ORDER BY id',
            'workout_sets':'SELECT id,workout_log_id,exercise_id,set_number,reps,weight_kg FROM workout_sets ORDER BY id',
        }
        return {key:hashlib.sha256(self.sql(db,q).encode()).hexdigest() for key,q in queries.items()}

    def reward_counts(self,db):
        return {t:int(self.sql(db,'SELECT count(*) FROM '+t)) for t in ROLLBACK_TABLES}

    def safety_http(self):
        port=self.a.api_port
        status,body,_=http_request(port,'/health');require(health_response(status,body),'Health degraded after seed')
        status,body,_=http_request(port,'/');require(status==200 and b'/assets/' in body,'No built frontend served')
        status,_,_=http_request(port,'/openapi.json');require(status==404,'OpenAPI unexpectedly public')
        status,_,_=http_request(port,'/api/auth',method='POST',headers={'Authorization':'tma dev=-901'});require(status in (401,403),'DEV_AUTH not denied')
        signed=synthetic_headers()
        status,body,headers=http_request(port,'/api/subscription',headers=signed)
        require(status==200 and json.loads(body).get('checkout_available') is False,'Authenticated synthetic checkout gate not closed')
        require({k.lower():v for k,v in headers.items()}.get('cache-control')=='private, no-store','Authenticated response not private/no-store')
        for path in ('/api/economy','/api/academy','/api/health-diary'):
            status,_,_=http_request(port,path,headers=signed);require(status==404,'Authenticated preview endpoint unexpectedly allowed')
        status,_,_=http_request(port,'/api/subscription/checkout',method='POST',headers=signed,body=b'{"sku":"pro_30"}')
        require(status==503,'Checkout not denied with synthetic credentials')
        require(self.sql(DB,'SELECT count(*) FROM star_orders')=='0','Disabled checkout created an order')
        self.evidence['http']={'health':200,'frontend':200,'openapi':404,'dev_auth':'denied','signed_preview':404,'signed_checkout':503,'private_no_store':True}

    def execute(self):
        self.clone(self.old,self.a.base);self.clone(self.new,self.a.candidate)
        require(git(self.new,'rev-parse','HEAD^{tree}')==self.a.tree and sha256(self.new/'frontend/package-lock.json')==self.a.lock_sha,'Staged source mismatch')
        self.step('exact detached source and npm lock checked')
        pylist=run([self.a.python,'-c','import json,importlib.metadata as m;print(json.dumps(sorted((d.metadata["Name"],d.version) for d in m.distributions())))'],env=runtime_env(self.home,self.a.pg_port,DB))
        (self.out/'python-runtime-versions.json').write_bytes(pylist)
        self.evidence['python_runtime_sha256']=sha256(self.out/'python-runtime-versions.json')
        e=build_env(self.home)
        self.evidence['node']=run(['node','--version'],env=e).decode().strip();self.evidence['npm']=run(['npm','--version'],env=e).decode().strip()
        self.evidence['frontend_test_workers']=1
        for name,cmd in [('npm-ci',['npm','ci','--no-audit','--no-fund']),('npm-lint',['npm','run','lint']),('npm-test',['npm','test','--','--maxWorkers=1']),('npm-build',['npm','run','build'])]:
            self.logrun(name,cmd,cwd=self.new/'frontend',env=e);self.step(name+' passed')
        require(sha256(self.new/'frontend/package-lock.json')==self.a.lock_sha,'npm changed pinned lockfile')
        require(not git(self.new,'status','--porcelain','--untracked-files=no'),'Build changed tracked source')
        artifact=artifact_manifest(self.new/'frontend/dist')
        self.write('frontend-artifact.json',artifact)
        self.evidence['frontend_artifact']={'files':len(artifact),'bytes':sum(x['bytes'] for x in artifact.values()),'manifest_sha256':sha256(self.out/'frontend-artifact.json')}
        # A fresh cluster, owned by this invocation, on a non-default loopback port.
        init=['-D',self.data,'-A','trust','-U',PG_USER,'--encoding=UTF8','--locale=C.UTF-8']
        if self.a.pg_share:init.extend(['-L',self.a.pg_share])
        self.pg('initdb',*init)
        check_free(self.a.pg_port)
        try:
            self.pg('pg_ctl','-D',self.data,'-l',self.out/'postgres.log','-w','-t','45','-o',f"-h 127.0.0.1 -p {self.a.pg_port} -c unix_socket_directories='' -c shared_buffers=32MB -c max_connections=35",'start')
        except GateError:
            # pg_ctl may report a failed startup with an owned process still alive.
            # Check only our fresh data directory, never a service or foreign PID.
            try:self.pg('pg_ctl','-D',self.data,'status');self.pg_started=True
            except GateError:pass
            raise
        self.pg_started=True;self.guard_cluster()
        self.evidence['postgres']=self.sql('postgres','SHOW server_version');self.evidence['pg_dump']=self.pg('pg_dump','--version').decode().strip()
        self.create_db(DB);self.empty(DB)
        self.evidence['baseline_seed']=self.seed(self.old,DB);self.python(self.old,DB,FIXTURE);self.python(self.old,DB,DECRYPT)
        self.start_api(self.old,DB,'baseline-api');self.stop_api();self.quiescent(DB)
        before=self.catalog(DB);history=self.fixture_identity(DB)
        self.step('baseline seeded, historical fixture written, old API healthy then stopped')
        fingerprint=self.fingerprint(DB);sequences=self.sequences(DB)
        dump=self.out/'pre-update-synthetic.dump'
        self.pg('pg_dump','--no-password','-h','127.0.0.1','-p',self.a.pg_port,'-U',PG_USER,'-d',DB,'--format=custom','--file',dump)
        archive_sha=verify_archive_bytes(dump)
        toc=self.pg('pg_restore','--list',dump).decode();require(all(re.search(r'\bTABLE\s+public\s+'+t+r'\s',toc) for t in CHECK_TABLES),'Archive missing required table')
        self.create_db(RESTORE_DB);self.empty(RESTORE_DB);verify_archive_bytes(dump,archive_sha)
        self.pg('pg_restore','--no-password','-h','127.0.0.1','-p',self.a.pg_port,'-U',PG_USER,'-d',RESTORE_DB,'--single-transaction','--exit-on-error','--no-owner','--no-acl',dump)
        require(self.fingerprint(RESTORE_DB)==fingerprint,'Restore verification mismatch')
        require(self.sequences(RESTORE_DB)==sequences,'Restored sequences mismatch')
        self.python(self.old,RESTORE_DB,DECRYPT)
        self.evidence['backup']={'verified':True,'sha256':archive_sha,'bytes':dump.stat().st_size,'tables_verified':len(fingerprint),'sequences_verified':len(sequences),'restore_key_verified':True}
        self.step('backup restored into separate empty database; all table hashes matched')
        # This is the first candidate migration, after backup was verified and writer stopped.
        self.quiescent(DB);verify_archive_bytes(dump,archive_sha)
        self.start_api(self.new,DB,'candidate-migration-api');self.stop_api();self.quiescent(DB)
        require(self.fixture_identity(DB)==history,'Migration changed historical data')
        self.python(self.new,DB,DECRYPT)
        first=self.seed(self.new,DB);afterfirst=self.catalog(DB);first_hashes=self.catalog_hashes(DB)
        second=self.seed(self.new,DB);aftersecond=self.catalog(DB)
        delta=catalog_delta(before,afterfirst)
        require(first==delta and not any(second.values()) and afterfirst==aftersecond,'Seed failed identity/idempotency gate')
        require(self.catalog_hashes(DB)==first_hashes,'Repeat seed changed catalog rows or program items')
        require(self.fixture_identity(DB)==history,'Seed changed historical data or workout FK')
        self.python(self.new,DB,DECRYPT)
        self.evidence['seed']={'first':first,'repeat':second,'old_catalog_ids':{k:len(v) for k,v in before.items()},'historical_rows_and_fk_preserved':True}
        self.step('candidate migration, historical FK and encrypted values preserved, catalog seed idempotent')
        self.start_api(self.new,DB,'candidate-ready-api',gate_probe=True);self.safety_http();self.stop_api();self.quiescent(DB)
        self.step('candidate served actual build; health and disabled-sensitive-feature checks passed')
        counts=self.reward_counts(DB)
        self.evidence['rollback']={'actual_counts':counts,'pre_activation':rollback_policy(backup_verified=True,writers_admitted=False,counts=counts,activation_history='never'),
                                  'after_writers':rollback_policy(backup_verified=True,writers_admitted=True,counts=counts,activation_history='never')}
        require(self.evidence['rollback']['pre_activation']=='PRE_ACTIVATION_REVIEW_ONLY','Unexpected economy state before activation')
        # Policy probe with an actual synthetic reward account inside a rolled-back SQL transaction.
        result=self.sql(DB,"BEGIN; INSERT INTO reward_accounts(user_id,base_xp,base_level,tz,epoch,legacy_items) SELECT id,1000,6,'UTC',CURRENT_DATE,'[]'::json FROM users WHERE telegram_id=710000001; SELECT count(*) FROM reward_accounts; ROLLBACK")
        require(result=='1' and self.reward_counts(DB)==counts,'Rollback policy probe did not stay synthetic and rolled back')
        self.evidence['rollback']['simulated_activated_account']=rollback_policy(backup_verified=True,writers_admitted=False,counts=counts|{'reward_accounts':int(result)},activation_history='activated')
        require(self.evidence['rollback']['simulated_activated_account']=='ROLL_FORWARD_ONLY','Post-activation downgrade not blocked')
        require(rollback_policy(backup_verified=True,writers_admitted=False,counts=counts,activation_history='activated')=='ROLL_FORWARD_ONLY','Historical activation ignored after ledger/account deletion')
        self.step('rollback policy refused old binary after synthetic activation or admitted writes')
        if self.a.full_backend:
            self.create_db(TEST_DB);self.empty(TEST_DB)
            self.logrun('backend-tests',[self.a.python,'-m','pytest','-q'],cwd=self.new,env=self.env(TEST_DB),timeout=2400)
            self.evidence['backend_suite']='passed';self.step('full backend suite passed')
        else:self.evidence['backend_suite']='not run; independent exact candidate CI required'
        require(git(self.new,'rev-parse','HEAD')==self.a.candidate and git(self.new,'rev-parse','HEAD^{tree}')==self.a.tree,'Candidate drift')
        require(sha256(self.new/'frontend/package-lock.json')==self.a.lock_sha,'Lockfile drift')

    def cleanup(self):
        self.stop_api()
        if self.pg_started:
            self.pg('pg_ctl','-D',self.data,'-m','fast','-w','-t','30','stop')
            self.pg_started=False


def main(argv=None):
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('repo','out','python','pg-bin'):p.add_argument('--'+name,type=Path,required=True)
    p.add_argument('--pg-share',type=Path);p.add_argument('--pg-lib',type=Path)
    for name in ('base','candidate','tree','lock-sha','confirm'):p.add_argument('--'+name,required=True)
    for name in ('pg-port','api-port'):p.add_argument('--'+name,type=int,required=True)
    p.add_argument('--full-backend',action='store_true')
    a=p.parse_args(argv)
    os.umask(0o077)
    try:
        require(os.geteuid()!=0,'Run synthetic rehearsal as unprivileged user, never root')
        evidence=validate_source(a)|{'steps':[],'production':'NO_GO_UNREVIEWED'}
        a.repo=a.repo.resolve();a.out=a.out.resolve()
        # Do not resolve the virtualenv executable symlink; it anchors sys.prefix.
        a.python=a.python.absolute();a.pg_bin=a.pg_bin.resolve()
        if a.pg_share:a.pg_share=a.pg_share.resolve()
        if a.pg_lib:a.pg_lib=a.pg_lib.resolve()
        require(a.python.is_file() and os.access(a.python,os.X_OK),'Python environment missing')
        require(all(os.access(a.pg_bin/b,os.X_OK) for b in ('initdb','pg_ctl','postgres','psql','pg_dump','pg_restore')),'Matching PostgreSQL executables required')
        check_free(a.pg_port);check_free(a.api_port)
    except GateError as exc:
        print('REFUSED: '+str(exc),file=sys.stderr);return 2
    a.out.mkdir(mode=0o700,exist_ok=False)
    rehearsal=Rehearsal(a,a.out,evidence)
    try:
        rehearsal.execute()
        rehearsal.cleanup()
        evidence['status']='REHEARSAL_PASS'
        rehearsal.write('result.json',evidence)
        print('REHEARSAL_PASS; production remains NO_GO_UNREVIEWED',flush=True)
        return 0
    except BaseException as exc:
        # No PASS marker on failure. Preserve synthetic evidence, never automatic restore/downgrade.
        evidence['status']='REHEARSAL_FAILED';evidence['error']=str(exc) if isinstance(exc,GateError) else type(exc).__name__
        try:rehearsal.cleanup()
        except BaseException as cleanup: evidence['cleanup_error']=type(cleanup).__name__
        rehearsal.write('result.json',evidence)
        print('REHEARSAL_FAILED: '+evidence['error'],file=sys.stderr);return 1


if __name__=='__main__':raise SystemExit(main())
