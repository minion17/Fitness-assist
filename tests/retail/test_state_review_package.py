import json
from pathlib import Path
from backend.core.search import candidate_allowed
from backend.core.retail_selection import NUTRIENTS
from backend.seed.retail_import import apply_review

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / 'content/products/retail/completion-2026-12-12/full-snapshot.json'
REVIEW = ROOT / 'content/products/retail/state-review-2026-12-13/review.json'


def test_state_review_keeps_identity_nutrition_and_barcode():
    before = json.loads(BASE.read_text())
    review = json.loads(REVIEW.read_text())
    bykey = {r['retail_key']:r for r in before}
    after = apply_review(before, review)
    assert len(review['updates']) == 11
    assert len(after) == len(before) - 2
    for row in review['updates']:
        previous = bykey[row['retail_key']]
        for field in (*NUTRIENTS,'barcode','brand'):
            assert row.get(field) == previous.get(field)
        assert row['name'] != previous['name']
        assert {s['url'] for s in row['sources']} == {s['url'] for s in previous['sources']}
        assert any(s.get('state_review',{}).get('checked_date')=='2026-12-13' for s in row['sources'])
    assert not set(review['hold_keys']) & {r['retail_key'] for r in after}


def test_reviewed_product_states_are_searchable_without_confusion():
    rows = json.loads(REVIEW.read_text())['updates']
    bykey = {r['retail_key']:r['name'] for r in rows}
    pumpkin = bykey['3b9a8f46cd0c60e13f88']
    assert candidate_allowed('тыква замороженная',pumpkin)
    assert not candidate_allowed('тыква свежая',pumpkin)
    rice = bykey['a05a291af31dfc7edc66']
    assert candidate_allowed('рис сухой',rice)
    assert not candidate_allowed('рис готовый',rice)
    chicken = bykey['2be7364dbd734988dc7e']
    assert candidate_allowed('куриная грудка готовая',chicken)
    assert not candidate_allowed('куриная грудка сырая',chicken)


def test_frozen_ready_meal_has_both_states():
    rows = json.loads(REVIEW.read_text())['updates']
    row = next(r for r in rows if r['retail_key']=='d3250424b15dbe1a4ca0')
    proof = next(s['state_review'] for s in row['sources'] if 'state_review' in s)
    assert proof['storage_state']=='frozen'
    assert proof['preparation_state']=='ready'
    assert candidate_allowed('рис готовый замороженный',row['name'])
    assert not candidate_allowed('рис сухой',row['name'])


BATCH = ROOT / 'content/products/retail/state-review-2026-12-13-b/review.json'


def test_second_review_keeps_previous_clarifications_and_holds():
    before=json.loads(BASE.read_text())
    first=json.loads(REVIEW.read_text());second=json.loads(BATCH.read_text())
    composed=apply_review(apply_review(before,first),second)
    indexed={r['retail_key']:r for r in composed}
    assert len(second['updates'])==12
    assert len(composed)==10681
    for row in first['updates']:
        assert indexed[row['retail_key']]==row
    assert not set(first['hold_keys']) & indexed.keys()
    original={r['retail_key']:r for r in before}
    for row in second['updates']:
        for field in (*NUTRIENTS,'barcode','brand'):
            assert row.get(field)==original[row['retail_key']].get(field)


def test_second_review_separates_ready_chicken_and_uncooked_semifinished():
    rows=json.loads(BATCH.read_text())['updates'];indexed={r['retail_key']:r for r in rows}
    ready=indexed['7039a953436f79dc6b70']['name']
    assert candidate_allowed('куриная грудка готовая',ready)
    assert not candidate_allowed('куриная грудка сырая',ready)
    duck=indexed['4e3c7b4d047fabf008a3']['name']
    assert candidate_allowed('утка апельсины',duck)
    assert not candidate_allowed('утка готовая',duck)
    breaded=indexed['8e656350e0f5f951beb8']['name']
    assert not candidate_allowed('филе готовое',breaded)


def test_kimchi_does_not_get_an_invented_chilled_storage_label():
    rows=json.loads(BATCH.read_text())['updates']
    row=next(r for r in rows if r['retail_key']=='c60451c33736a793cfbe')
    proof=next(s['state_review'] for s in row['sources'] if 'state_review' in s)
    assert proof['preparation_state']=='ready'
    assert proof['storage_state']=='ambient'
    assert proof['storage_temperature_c']==[1,25]
    assert 'охлажден' not in row['name']
    assert not candidate_allowed('капуста свежая',row['name'])
