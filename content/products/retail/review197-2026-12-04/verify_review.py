"""Offline review-package checks. No network, DB access or automatic import."""
import collections,hashlib,json,math
from pathlib import Path
ROOT=Path(__file__).resolve().parent
FIELDS=('kcal','protein_g','fat_g','carbs_g','sugar_g','salt_g','fiber_g')
def read(name):return json.loads((ROOT/name).read_text(encoding='utf-8'))
def main():
 old=read('original-held.json');dispositions=read('dispositions.json');rows=read('reviewed-products.json');new=read('new-approved-products.json');summary=read('summary.json');proofs=read('source-evidence.json')
 assert len(old)==len(dispositions)==197
 assert {r['retail_key'] for r in old}=={r['retail_key'] for r in dispositions}
 assert len({r['retail_key'] for r in dispositions})==197
 assert len(rows)==161 and len(new)==8 and len({r['retail_key'] for r in rows})==161
 assert len({(r['name'],r.get('brand')) for r in rows})==161
 assert len({p['retail_key'] for p in proofs})==8
 assert sum(bool(d['approved_product_keys']) for d in dispositions)==5
 assert sum(not d['approved_product_keys'] for d in dispositions)==192
 assert sum(d['status']=='split_by_manufacturer' for d in dispositions)==3
 allowed={r['retail_key'] for r in rows};newkeys={r['retail_key'] for r in new}
 assert set(x for d in dispositions for x in d['approved_product_keys'])==newkeys
 for r in rows:
  assert r['review_state']=='source_checked' and r['nutrition_basis']=='100 g' and r['sources']
  for k in FIELDS:
   v=r.get(k)
   if k in FIELDS[:4]:assert v is not None
   if v is not None:assert not isinstance(v,bool) and math.isfinite(v) and 0<=v<=(950 if k=='kcal' else 100)
  assert r['protein_g']+r['fat_g']+r['carbs_g']<=101
  if r.get('sugar_g') is not None:assert r['sugar_g']<=r['carbs_g']+.2
  assert all(s['url'].startswith('https://') and s['basis']=='100 g' for s in r['sources'])
 for r in new:
  assert r.get('barcode') is None
  assert r['resolved_from'] in {p['retail_key'] for p in old}
  if r.get('identity_kind')=='manufacturer_specific_variant':assert r['manufacturer'] in r['name'] and r['sources'][0]['manufacturer']==r['manufacturer']
 for d in dispositions:
  assert d['status'] and d['explanation'] and d['checked_date']=='2026-12-04'
  assert d['search_evidence_files']
  if d['approved_product_keys']:assert set(d['approved_product_keys'])<=allowed
 assert summary['disposition_counts']==dict(collections.Counter(d['status'] for d in dispositions))
 manifest=read('manifest.json')
 for filename,sha in manifest['sha256'].items():assert hashlib.sha256((ROOT/filename).read_bytes()).hexdigest()==sha,filename
 print('PASS: 197 dispositions; 161 reviewed products; 8 newly approved variants from 5 original cards; 192 remain held; source links and hashes verified.')
if __name__=='__main__':main()
