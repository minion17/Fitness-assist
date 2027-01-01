"""Local synthetic PostgreSQL fixture management. Never accepts a remote host or arbitrary database."""
import asyncpg,asyncio,sys,os
assert os.environ.get('UX_DB_ONLY')=='synthetic-local'
async def main():
    cmd=sys.argv[1]
    if cmd=='init':
        c=await asyncpg.connect(host='127.0.0.1',port=55486,user='fitness',database='postgres')
        for db in ('ux_audit_dev_xp_preview','ux_audit_free'):
            if not await c.fetchval('SELECT 1 FROM pg_database WHERE datname=$1',db):await c.execute('CREATE DATABASE '+db)
        await c.close()
    elif cmd=='pro':
        c=await asyncpg.connect(host='127.0.0.1',port=55486,user='fitness',database='ux_audit_free')
        await c.execute("UPDATE users SET pro_until=now()+interval '30 days' WHERE telegram_id=80001002")
        await c.close()
    else:raise ValueError(cmd)
asyncio.run(main())
