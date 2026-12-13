"""Read-only verification against the isolated local reviewed catalogue."""
import asyncio
import json
import sys
from pathlib import Path
from sqlalchemy import select, func
from sqlalchemy.engine import make_url
ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0,str(ROOT))
from backend.api.main import search_products
from backend.core.config import settings
from backend.database.db import SessionLocal, engine
from backend.database.models import Product

HERE = Path(__file__).resolve().parent
CASES = [
 ('тыква замороженная','3b9a8f46cd0c60e13f88',True),
 ('тыква свежая','3b9a8f46cd0c60e13f88',False),
 ('капуста брокколи замороженная','c760018118d215362c29',True),
 ('капуста брокколи свежая','c760018118d215362c29',False),
 ('морковь мини замороженная','f9939b37a06d93982a99',True),
 ('морковь мини свежая','f9939b37a06d93982a99',False),
 ('морковь свежая','6a9486ad108191211b6e',True),
 ('куриная грудка готовая лимонный перец','2be7364dbd734988dc7e',True),
 ('куриная грудка сырая','2be7364dbd734988dc7e',False),
 ('рис бириани сухой','a05a291af31dfc7edc66',True),
 ('рис бириани готовый','a05a291af31dfc7edc66',False),
 ('рис готовый замороженный','d3250424b15dbe1a4ca0',True),
 ('гречка готовая замороженная','7bfd003e446788cdb2d7',True),
 ('клубника свежая','4ef77403e5cf81366aad',False),
 ('клубника готовое пюре','4ef77403e5cf81366aad',True),
 ('пицца замороженная','expand-fe55a2e54c9cd77b4e25',True),
 ('салат готовый цезарь с курицей','expand-9f3f35af614810d19af4',True),
 ('торт медовик готовый','expand-d98728b99b38074e7f0e',True),
]
async def main(cases=CASES, output=HERE/'search-verification.json', previous_path=None):
 url=make_url(settings.database_url)
 assert url.host in ('localhost','127.0.0.1','::1') and (url.database or '').startswith('setly_quality_')
 examples=[];empty=[]
 async with SessionLocal() as s:
  active=await s.scalar(select(func.count()).select_from(Product).where(Product.retail_key.is_not(None),Product.retail_searchable.is_(True)))
  assert active==10681,active
  for q,key,present in cases:
   rows=await search_products(q=q,retail_only=True,quiet=True,tg=None,session=s)
   found=key in {r['retail_key'] for r in rows}
   assert found==present,(q,key,found)
   examples.append({'query':q,'expected_key':key,'expected_present':present,'passed':True,'rows':[{'name':r['name'],'retail_key':r['retail_key']} for r in rows]})
  for key in json.loads((HERE/'review.json').read_text())['hold_keys']:
   p=await s.scalar(select(Product).where(Product.retail_key==key))
   assert p is not None and not p.retail_searchable
  scenarios=json.loads((HERE.parent/'completion-2026-12-12/scenarios.json').read_text())
  cases=[c for u in scenarios['users'] for c in u['queries']]
  for i,case in enumerate(cases):
   rows=await search_products(q=case['query'],retail_only=True,quiet=True,tg=None,session=s)
   if not rows:empty.append(case['query'])
   if (i+1)%300==0:print(i+1,flush=True)
  await s.rollback()
 await engine.dispose()
 previous=json.loads((previous_path or ROOT/'docs/qa/nutrition-food-filters-20261213/summary.json').read_text())
 previous=previous.get('summary',previous)
 summary={'active_products':active,'targeted_state_checks_passed':len(examples),'scenario_entries_checked':len(cases),'empty_retail_queries':empty,'new_empty_retail_queries':sorted(set(empty)-set(previous['empty_retail_queries'])),'method':'Синтетические проверки, не процент семантической точности и не реальные пользователи.'}
 output.write_text(json.dumps({'summary':summary,'state_examples':examples},ensure_ascii=False,indent=2));print(json.dumps({k:v for k,v in summary.items() if k!='empty_retail_queries'},ensure_ascii=False))
if __name__=='__main__':
 import argparse
 parser=argparse.ArgumentParser();parser.add_argument('--cases',type=Path);parser.add_argument('--output',type=Path,default=HERE/'search-verification.json');parser.add_argument('--previous',type=Path);args=parser.parse_args()
 asyncio.run(main(json.loads(args.cases.read_text()) if args.cases else CASES,args.output,args.previous))
