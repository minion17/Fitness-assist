"""Optional synthetic demo setup. Run while run-local.sh listens; refuses real hosts/accounts."""
from urllib.request import Request,urlopen
import json,asyncio
from backend.database import economy as e
from backend.database.db import SessionLocal,engine
from backend.database.models import User
from sqlalchemy import select
assert e.enabled() and e.preview_allowed()
base='http://127.0.0.1:5189'
profile={'sex':'male','birth_year':1998,'height_cm':182,'weight_kg':78.4,'activity':'moderate','goal':'weight_loss'}
def request(path,method,payload=None):
    req=Request(base+path,method=method,headers={"Authorization":"tma dev=-987","X-Timezone":"UTC","Content-Type":"application/json"},data=json.dumps(payload).encode() if payload is not None else None)
    with urlopen(req,timeout=10) as r:return r.read()
request('/api/auth','POST')
request('/api/consent','POST',{'health':False})
request('/api/profile','PUT',profile)
async def initial_xp():
    try:
        async with SessionLocal() as s:
            u=await s.scalar(select(User).where(User.telegram_id==-987).with_for_update())
            assert u is not None and u.telegram_id==-987
            if await s.get(e.RewardAccount,u.id) is None:
                u.xp=2000  # Synthetic old XP only; never inject diamonds/client-side balances.
                await s.commit()
    finally:await engine.dispose()
asyncio.run(initial_xp())
print("Synthetic profile ready; open http://127.0.0.1:5189/?dev=987.")
