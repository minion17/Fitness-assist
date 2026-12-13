"""Replay every saved user query and check explicit state constraints against actual API results."""
import asyncio,hashlib,json,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[2];sys.path.insert(0,str(ROOT))
from backend.api.main import search_products
from backend.database.db import SessionLocal,engine
BASE=ROOT/'content/products/retail/completion-2026-12-12/scenarios.json'
OUT=HERE
state_queries={
 'тыква замороженная':{'storage_state':'frozen'},'тыква свежая':{'forbid_storage':'frozen'},
 'клубника замороженная':{'storage_state':'frozen'},'клубника свежая':{'forbid_storage':'frozen'},
 'рис готовый':{'forbid_preparation':['raw','requires_cooking']},
 'гречка готовая':{'forbid_preparation':['raw','requires_cooking']},
 'рис сухой':{'forbid_storage':'frozen','forbid_preparation':['ready']},
 'гречка сухая':{'forbid_storage':'frozen','forbid_preparation':['ready']},
 'куриная грудка сырая':{'forbid_preparation':['ready']},
 'куриная грудка готовая':{'forbid_preparation':['raw','requires_cooking']},
 'грудка охлажденная':{'forbid_storage':'frozen'},
 'кофе готовый':{'forbid_preparation':['raw','requires_cooking']},
 'морковь свежая':{'forbid_storage':'frozen','forbid_preparation':['ready']},
 'капуста свежая':{'forbid_storage':'frozen','forbid_preparation':['ready']},
 'котлеты морозко замороженные':{'storage_state':'frozen','forbid_preparation':['ready']},
}
async def main():
 scenarios=json.loads(BASE.read_text());results=[];state_results=[]
 async with SessionLocal() as s:
  if '--states-only' in sys.argv:
   results=json.loads((OUT/'scenario-results.json').read_text())
   assert [(r['user'],r['query']) for r in results]==[(u['user'],c['query']) for u in scenarios['users'] for c in u['queries']]
  else:
   for user in scenarios['users']:
    for case in user['queries']:
     rows=await search_products(q=case['query'],retail_only=True,quiet=True,tg=None,session=s)
     results.append({'user':user['user'],**case,'returned_count':len(rows),'top5':[{k:r.get(k) for k in ['retail_key','name','storage_state','preparation_state']} for r in rows[:5]]})
    print('USER',user['user'],len(results),flush=True)
  for query,rules in state_queries.items():
   rows=await search_products(q=query,retail_only=True,quiet=True,tg=None,session=s);violations=[]
   for r in rows:
    if rules.get('storage_state') and r.get('storage_state') not in (None,rules['storage_state']):violations.append(r['retail_key'])
    if 'forbid_storage' in rules and rules['forbid_storage']==r.get('storage_state'):violations.append(r['retail_key'])
    if r.get('preparation_state') in rules.get('forbid_preparation',[]):violations.append(r['retail_key'])
    if r.get('state_conflict'):violations.append(r['retail_key'])
   state_results.append({'query':query,'rules':rules,'returned_count':len(rows),'violations':sorted(set(violations))})
  await s.rollback()
 await engine.dispose()
 assert len(results)==1500
 summary={'scenario_queries_checked':len(results),'distinct_query_strings':len({r['query'] for r in results}),'distinct_intents':len({r['intent'] for r in results}),'queries_without_results':[{'query':r['query'],'intent':r['intent']} for r in results if not r['returned_count']],'state_queries_checked':len(state_results),'state_violations':sum(len(r['violations']) for r in state_results),'state_queries_without_results':[r['query'] for r in state_results if not r['returned_count']],'scenario_sha256':hashlib.sha256(BASE.read_bytes()).hexdigest(),'method':'Синтетические запросы, не реальные пользователи. Наличие результата не доказывает семантическую точность.'}
 for name,data in [('scenario-results',results),('state-query-results',state_results),('scenario-summary',summary)]:
  (OUT/(name+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2 if name.endswith('summary') else None)+'\n')
 print('DONE',json.dumps(summary,ensure_ascii=False),flush=True)
 assert not summary['state_violations'],summary
asyncio.run(main())
