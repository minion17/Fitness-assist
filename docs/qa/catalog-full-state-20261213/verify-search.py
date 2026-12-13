"""Read-only real search for EVERY active canonical card. Does not seed, log meals or write misses."""
import asyncio,json,sys,time
from pathlib import Path
from sqlalchemy import select
ROOT=Path(__file__).resolve().parents[3];sys.path.insert(0,str(ROOT))
from backend.api.main import search_products
from backend.database.db import SessionLocal,engine
from backend.database.models import Product
from backend.seed.retail_import import apply_review
OUT=Path(__file__).resolve().parent
DATA=ROOT/'content/products/retail'
rows=json.loads((DATA/'completion-2026-12-12/full-snapshot.json').read_text())
for name in ['state-review-2026-12-13','state-review-2026-12-13-b','state-review-2026-12-13-full']:
 rows=apply_review(rows,json.loads((DATA/name/'review.json').read_text()))
results=[];started=time.monotonic()
async def worker(chunk):
 async with SessionLocal() as s:
  for row in chunk:
   query=row['name']
   if row.get('brand') and row['brand'].casefold() not in query.casefold():query+=' '+row['brand']
   if len(query)>100:query=query[:100].rsplit(' ',1)[0]
   found=await search_products(q=query,retail_only=True,quiet=True,tg=None,session=s)
   record={'retail_key':row['retail_key'],'query':query,'found_own_card':row['retail_key'] in {r['retail_key'] for r in found},'returned_count':len(found)}
   if not record['found_own_card']:record.update(name=row['name'],brand=row.get('brand'),top5=[r['name'] for r in found[:5]])
   results.append(record)
   if len(results)%1000==0:print(len(results),'/',len(rows),'seconds',round(time.monotonic()-started),flush=True)
  await s.rollback()
async def main():
 async with SessionLocal() as s:
  keys=set(await s.scalars(select(Product.retail_key).where(Product.retail_key.is_not(None),Product.retail_searchable.is_(True),Product.owner_user_id.is_(None))))
  assert keys=={r['retail_key'] for r in rows},'Local DB does not contain the complete canonical snapshot'
 await asyncio.gather(*(worker(rows[i::4]) for i in range(4)))
 await engine.dispose()
 (OUT/'search-after.json').write_text(json.dumps(results,ensure_ascii=False)+'\n')
 assert len(results)==len(rows)==10681
 missing=[r['retail_key'] for r in results if not r['found_own_card']]
 print('DONE',len(results),'missing',len(missing));assert not missing,missing
asyncio.run(main())
