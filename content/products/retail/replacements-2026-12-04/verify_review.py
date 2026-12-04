"""Offline consistency verification for the ready replacement batch."""
import collections,hashlib,json,math
from pathlib import Path
from quality import F,family,source_id,problems
B=Path(__file__).resolve().parent
def read(n):return json.loads((B/n).read_text())
def main():
 ready=read('ready-products.json');new=read('new-replacements.json');mapping=read('replacement-map.json');proofs=read('source-evidence.json');summary=read('summary.json');dedup=read('deduplication.json')
 keys=lambda rows:{p['retail_key'] for p in rows}
 assert len(ready)==len(keys(ready))==352 and len(new)==len(keys(new))==165
 assert len(mapping)==165 and len({x['previous_key'] for x in mapping})==165 and {x['replacement_key'] for x in mapping}==keys(new)
 assert len(proofs)==165 and keys(proofs)==keys(new)
 assert not {x['previous_key'] for x in mapping}&keys(ready)
 assert len(dedup)==1 and dedup[0]['excluded_key'] not in keys(ready) and dedup[0]['retained_key'] in keys(ready)
 previous=json.loads((B.parent/'review185-2026-12-04/reviewed-products.json').read_text());prior={p['retail_key']:p for p in previous}
 assert all(prior[p['retail_key']]==p for p in ready if p['retail_key'] not in keys(new))
 assert keys(ready)-keys(new)==set(prior)-{dedup[0]['excluded_key']}
 seen={family(p['name']) for p in previous};articles={source_id(s['url']) for p in previous for s in p['sources']}
 for p in new:
  assert family(p['name']) not in seen,p['name'];seen.add(family(p['name']))
  assert not any(source_id(s['url']) in articles for s in p['sources']);articles|={source_id(s['url']) for s in p['sources']}
 for p in ready:
  assert not problems(p),p['name']
  assert p['review_state']=='source_checked' and p['nutrition_basis']=='100 g' and p['sources']
  for field in F:
   v=p.get(field)
   if field in F[:4]:assert v is not None
   if v is not None:assert not isinstance(v,bool) and math.isfinite(v) and 0<=v<=(950 if field=='kcal' else 100)
  assert all(s['url'].startswith('https://') and s['basis']=='100 g' for s in p['sources'])
 for p in new:assert p['barcode'] is None
 assert summary['new_by_category']==dict(collections.Counter(p['collection_group'] for p in new))
 assert summary['new_by_store']==dict(collections.Counter(p['stores'][0] for p in new))
 assert summary['confirmed_replacements']==165 and summary['ready_cards']==352
 source_validation=read('source-validation.json');assert source_validation['verified_sources']==165
 assert keys(source_validation['results'])==keys(new) and all(x['source_hash_verified'] and x['nutrition_table_verified'] for x in source_validation['results'])
 live=read('live-validation.json');assert live['ready_found']==352 and live['new_found']==165 and live['held_and_duplicate_absent']==166
 assert all(x['rank'] for x in live['positive_checks']) and all(x['rank'] is None for x in live['negative_checks'])
 imported=read('import-validation.json');assert imported['active_retail_products']==10438 and imported['first_import']['added']==165 and imported['first_import']['hidden']==1
 assert imported['repeat_import']==dict(added=0,updated=0,unchanged=10438,hidden=0,conflicts=0)
 normalized=read('name-normalization.json');newbykey={p['retail_key']:p for p in new}
 assert len(normalized)==42 and all(x['retail_key'] in newbykey and newbykey[x['retail_key']]['name']==x['after'] for x in normalized)
 assert all(not p['name'].startswith('(у поставщика)') for p in ready)
 for name,sha in read('manifest.json')['sha256'].items():assert hashlib.sha256((B/name).read_bytes()).hexdigest()==sha,name
 print('PASS: 165 confirmed replacements, 352 ready cards, 165 held cards excluded, one package duplicate removed; preserved prior values, source checks, live checks and file hashes verified.')
if __name__=='__main__':main()
