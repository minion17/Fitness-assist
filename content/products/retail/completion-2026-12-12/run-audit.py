import asyncio,json,sys,time,hashlib
from pathlib import Path
from sqlalchemy import func,select
B=Path(__file__).resolve().parent; SC=B;repo=B.parents[3];sys.path.insert(0,str(repo))
from backend.api.main import search_products
from backend.database.db import SessionLocal,engine
from backend.database.models import Product
async def main():
 scenario=json.loads((SC/'scenarios.json').read_text());out=[]
 async with SessionLocal() as s:
  count=await s.scalar(select(func.count()).select_from(Product).where(Product.retail_searchable.is_(True),Product.retail_key.is_not(None)));assert count==10683,count
  for user in scenario['users']:
   for case in user['queries']:
    result=await search_products(q=case['query'],retail_only=True,quiet=True,tg=None,session=s)
    out.append(dict(user=user['user'],**case,rows=[{k:r.get(k) for k in ['name','brand','retail_key','kcal','protein_g','fat_g','carbs_g','category']} for r in result]))
   print('Пользователь',user['user'],'/',len(scenario['users']),flush=True)
  await s.rollback()
 await engine.dispose();(B/'results.json').write_text(json.dumps(dict(active_cards=count,scenario_sha256=hashlib.sha256((SC/'scenarios.json').read_bytes()).hexdigest(),results=out),ensure_ascii=False));print('Проверено',len(out))
asyncio.run(main())
