import asyncio,csv,json,subprocess,sys,collections
from pathlib import Path
repo=Path(__file__).resolve().parents[3];sys.path.insert(0,str(repo))
from backend.api import main as api
from backend.database.db import SessionLocal,engine
from backend.database.models import Product
from sqlalchemy import select,func
base=repo/'content/products/retail/completion-2026-12-12'
out=repo/'docs/qa/nutrition-food-filters-20261213'
namespace={'__file__':str(repo/'backend/core/search.py')}
exec(subprocess.check_output(['git','show','1b941bd:backend/core/search.py'],text=True),namespace)
old=lambda q,name,**_:namespace['candidate_allowed'](q,name)
new=api.candidate_allowed
scenarios=json.loads((base/'scenarios.json').read_text());queries=list(dict.fromkeys(c['query'] for u in scenarios['users'] for c in u['queries']))
queries=list(dict.fromkeys(queries+['мед','мёд','хлеб без глютена','лосось свежий','свежий лосось','помидоры свежие','медальоны','хлебцы без глютена']))
async def run():
 changed=[];lost=[];empty=[]
 async with SessionLocal() as s:
  count=await s.scalar(select(func.count()).select_from(Product).where(Product.retail_key.is_not(None),Product.retail_searchable.is_(True)))
  assert count==10683,count
  for i,q in enumerate(queries):
   api.candidate_allowed=old
   before=await api.search_products(q=q,retail_only=True,quiet=True,tg=None,session=s)
   api.candidate_allowed=new
   after=await api.search_products(q=q,retail_only=True,quiet=True,tg=None,session=s)
   if before and not after:lost.append(q)
   if not after:empty.append(q)
   if [x['retail_key'] for x in before]!=[x['retail_key'] for x in after]:changed.append({'query':q,'before_count':len(before),'after_count':len(after),'before_top5':' | '.join(x['name'] for x in before[:5]),'after_top5':' | '.join(x['name'] for x in after[:5])})
   if (i+1)%100==0: print(i+1,flush=True)
  await s.rollback()
 api.candidate_allowed=new
 await engine.dispose()
 with (out/'search-changes.csv').open('w') as f:
  w=csv.DictWriter(f,fieldnames=['query','before_count','after_count','before_top5','after_top5']);w.writeheader();w.writerows(changed)
 summary={'active_products':count,'scenario_entries':sum(len(u['queries']) for u in scenarios['users']),'distinct_query_strings_checked':len(queries),'changed_queries':len(changed),'queries_that_lost_all_results':lost,'empty_retail_queries':empty,'method':'Сравнение поиска до/после на одном каталоге, не оценка семантической точности и не реальные пользователи.'}
 (out/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2));print(json.dumps(summary,ensure_ascii=False),flush=True)
asyncio.run(run())
