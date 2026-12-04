"""Offline integrity checks for the complete 185-card review; no import or network."""
import collections,hashlib,json,math
from pathlib import Path
B=Path(__file__).resolve().parent
F=('kcal','protein_g','fat_g','carbs_g','sugar_g','salt_g','fiber_g')
def read(n):return json.loads((B/n).read_text())
def main():
 old=read('original-held.json');dispositions=read('dispositions.json');new=read('new-approved-products.json');allrows=read('reviewed-products.json');held=read('remaining-held.json');proofs=read('source-evidence.json');summary=read('summary.json')
 keys=lambda rows:{x['retail_key'] for x in rows}
 assert len(old)==len(dispositions)==185 and keys(old)==keys(dispositions)
 assert len(new)==len(proofs)==20 and keys(new)==keys(proofs)
 assert len(held)==165 and not keys(held)&keys(new) and keys(held)|keys(new)==keys(old)
 assert len(allrows)==len(keys(allrows))==188 and keys(new)<=keys(allrows)
 previous=json.loads((B.parent/'review192-2026-12-04/reviewed-products.json').read_text());assert allrows[:168]==previous
 assert {x['retail_key'] for x in dispositions if x['status']=='approved'}==keys(new)
 assert len({x['search_evidence_file'] for x in dispositions})==47
 for d in dispositions:
  assert d['checked_date']=='2026-12-04' and d['explanation'] and d['search_query'] and d['original_page_recheck']['status']
  assert bool(d['approved_product_keys'])==(d['status']=='approved')
 for p in allrows:
  assert p['review_state']=='source_checked' and p['nutrition_basis']=='100 g'
  for field in F:
   v=p.get(field)
   if field in F[:4]:assert v is not None
   if v is not None:assert not isinstance(v,bool) and math.isfinite(v) and 0<=v<=(950 if field=='kcal' else 100)
  assert p['protein_g']+p['fat_g']+p['carbs_g']<=101
  assert all(s['url'].startswith('https://') and s['basis']=='100 g' for s in p['sources'])
 original={p['retail_key']:p for p in old};proofbykey={p['retail_key']:p for p in proofs}
 for p in new:
  assert p['barcode'] is None and p['name']==original[p['retail_key']]['name']
  proof=proofbykey[p['retail_key']];assert proof['source_nutrition_excerpt'] and proof['identity_reason'] and proof['nutrition_basis']=='100 g'
  assert all(p.get(k)==proof['nutrition'].get(k) for k in F)
  assert proof['source_url'] in {s['url'] for s in p['sources']}
  for k in F[:4]:assert original[p['retail_key']][k] is None or p[k]==original[p['retail_key']][k]
  if p.get('sugar_g') is not None:assert p['sugar_g']<=p['carbs_g']+.2
 assert summary['disposition_counts']==dict(collections.Counter(x['status'] for x in dispositions))
 assert summary['queries_executed']==185 and summary['original_pages_captured']==181
 assert summary['approved_by_category']==dict(collections.Counter(x['collection_group'] for x in new))
 assert summary['remaining_held']==165 and summary['batch_ready']==188
 live=read('live-validation.json');assert live['new_products_found']==20 and live['held_products_checked']==165 and live['held_products_visible']==0
 assert all(x['rank'] for x in live['positive_checks']) and all(x['rank'] is None for x in live['negative_checks'])
 audit=read('audit-evidence.json');queries=[x for b in audit['indexed_search_batches'] for x in b['items']]
 assert len(queries)==185 and {x['key'] for x in queries}==keys(old)
 assert len(audit['original_page_results'])==185 and keys(audit['original_page_results'])==keys(old)
 for name,sha in read('manifest.json')['sha256'].items():assert hashlib.sha256((B/name).read_bytes()).hexdigest()==sha,name
 print('PASS: 185 individual outcomes; 20 new products; 165 unchanged held; 188 ready; previous 168 unchanged; sources, nutrients and file hashes checked.')
if __name__=='__main__':main()
