import collections,hashlib,json,math,re
from pathlib import Path
B=Path(__file__).resolve().parent
def read(n):return json.loads((B/n).read_text())
def main():
 new=read('new-products.json');ready=read('ready-products.json');summary=read('summary.json');sources=read('source-evidence.json');proof=read('source-validation.json');search=read('search-validation.json')
 assert len(new)==64 and len({p['retail_key'] for p in new})==64 and len(ready)==416
 previous=json.loads((B.parent/'replacements-2026-12-04/ready-products.json').read_text());assert ready[:352]==previous and ready[352:]==new
 assert {p['retail_key'] for p in sources}=={p['retail_key'] for p in new}
 assert proof['verified_products']==64 and all(p['source_hash_verified'] and p['official_name_verified'] and p['KBJU_verified'] for p in proof['results'])
 assert search['new_products_found']==64 and search['active_catalog']==10502 and all(p['rank'] and p['KBJU_matches'] for p in search['checks'])
 assert summary['by_group']==dict(collections.Counter(p['collection_group'] for p in new)) and summary['by_store']==dict(collections.Counter(p['stores'][0] for p in new))
 for p in new:
  assert p['review_state']=='source_checked' and p['nutrition_basis']=='100 g' and p['barcode'] is None
  for k in ['kcal','protein_g','fat_g','carbs_g','sugar_g','salt_g','fiber_g']:
   v=p.get(k)
   if k in ['kcal','protein_g','fat_g','carbs_g']:assert v is not None
   if v is not None:assert not isinstance(v,bool) and math.isfinite(v) and 0<=v<=(950 if k=='kcal' else 100)
  assert p['protein_g']+p['fat_g']+p['carbs_g']<=101
  assert all(s['url'].startswith('https://') and s['basis']=='100 g' for s in p['sources'])
 focus=read('focused-validation.json');assert len(focus['results'])==48 and focus['before_found']==16 and focus['after_found']==41
 assert sum(x['after_rank'] is not None for x in focus['results'])==41
 imported=read('import-validation.json');assert imported['first_import']==dict(added=64,updated=0,unchanged=10438,hidden=0,conflicts=0)
 assert imported['repeat_import']==dict(added=0,updated=0,unchanged=10502,hidden=0,conflicts=0)
 for name,sha in read('manifest.json')['sha256'].items():assert hashlib.sha256((B/name).read_bytes()).hexdigest()==sha,name
 print('PASS: 64 new products, 416 ready; previous 352 unchanged; source tables, search, focused cases, imports and hashes verified.')
if __name__=='__main__':main()
