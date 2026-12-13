"""The mass review must cover the inventory and may change only supported source metadata."""
import json
from pathlib import Path
from collections import Counter
from backend.core.product_state import classify_source_state, reviewed_product_states
from backend.seed.retail_import import apply_review
from backend.seed.retail_state_sources import norm,canonical

ROOT=Path(__file__).resolve().parents[2]/'content/products/retail'
FULL=ROOT/'state-review-2026-12-13-full'
load=lambda path:json.loads(path.read_text())


def test_full_ledger_accounts_for_every_record_and_preserves_hidden_cards():
    inventory=load(FULL/'inventory.json');ledger=load(FULL/'ledger.json');summary=load(FULL/'summary.json')
    assert len(inventory)==len(ledger)==len({r['retail_key'] for r in ledger})==10705
    assert {r['retail_key'] for r in inventory}=={r['retail_key'] for r in ledger}
    assert sum(r['retail_searchable'] for r in inventory)==10681
    assert dict(Counter(r['audit_status'] for r in ledger))==summary['counts']
    assert {r['retail_key'] for r in ledger if r['audit_status']=='previously_hidden'}=={r['retail_key'] for r in inventory if not r['retail_searchable']}


def test_full_review_changes_only_evidenced_state_metadata():
    rows=load(ROOT/'completion-2026-12-12/full-snapshot.json')
    for name in ['state-review-2026-12-13','state-review-2026-12-13-b']:
        rows=apply_review(rows,load(ROOT/name/'review.json'))
    old={r['retail_key']:r for r in rows};review=load(FULL/'review.json');facts=load(FULL/'source-facts.json')
    ledger={r['retail_key']:r for r in load(FULL/'ledger.json')}
    assert len(review['updates'])==6538
    assert review['hold_keys']==[]
    composed=apply_review(rows,review)
    assert len(composed)==10681
    for row in review['updates']:
        before=old[row['retail_key']]
        assert {k:v for k,v in row.items() if k!='sources'}=={k:v for k,v in before.items() if k!='sources'}
        assert len(row['sources'])==len(before['sources'])
        for source,previous in zip(row['sources'],before['sources']):
            assert {k:v for k,v in source.items() if k!='state_review'}=={k:v for k,v in previous.items() if k!='state_review'}
            if source.get('state_review')==previous.get('state_review'):
                continue
            proof=source['state_review'];fact=facts[proof['document_sha256']]
            assert proof['source_access'] in {'current','retained','indexed_cache'}
            assert proof['checked_date']=='2026-12-13'
            if proof['method']=='manufacturer_brand_product_and_pack_identity':
                assert row['name']=='Котлеты Морозко куриные, 330г'
                assert fact['package_g']==330
                assert proof['evidence_url']=='https://morozko.ru/catalog/kotleti/kurinye_423e/'
                assert proof['storage_state']=='frozen' and proof['preparation_state']=='requires_cooking'
            else:
                checked=next(s for s in ledger[row['retail_key']]['source_results'] if canonical(s['url'])==canonical(source['url']))
                if checked['identity']=='url_and_title_match':
                    assert norm(fact['title'])==norm(row['name']),row['name']
                classified=classify_source_state(fact)
                for field in ['storage_state','preparation_state','temperature_ranges_c']:
                    assert proof[field]==classified[field],row['name']
                assert not set(classified['issues']) & {'storage_conflict','preparation_conflict'}
        assert not reviewed_product_states(row['sources'])['state_conflict']
    counts=Counter()
    for row in composed:
        for dimension,value in reviewed_product_states(row['sources']).items():
            if dimension!='state_conflict' and value:counts[dimension+'_'+value]+=1
    assert dict(counts)==load(FULL/'summary.json')['confirmed_active_states']


def test_source_refresh_does_not_count_blocked_pages_as_individual_checks():
    refresh=load(FULL/'source-refresh.json');summary=load(FULL/'summary.json')['source_refresh']
    assert len(refresh)==summary['catalogue_urls_accounted']==10807
    assert dict(Counter(r['status'] for r in refresh.values()))==summary['status_counts']
    assert sum(bool(r.get('request_attempted')) for r in refresh.values())==summary['individual_requests_attempted']
    assert all(not r.get('request_attempted') for r in refresh.values() if r['status']=='host_access_unavailable')
