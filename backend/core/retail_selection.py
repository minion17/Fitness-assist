"""Select source-checked retail records without fabricating nutrients or discarding evidence."""
import math
import re
from urllib.parse import urlsplit

NUTRIENTS = ('kcal', 'protein_g', 'fat_g', 'carbs_g', 'sugar_g', 'salt_g', 'fiber_g')

def canonical_url(url):
    p = urlsplit(url or '')
    return (p.hostname or '').removeprefix('www.') + p.path.rstrip('/') if p.scheme == 'https' else ''

def valid_gtin(value):
    return (isinstance(value, str) and value.isascii() and value.isdigit() and len(value) in (8, 12, 13, 14)
            and (sum(int(c) * (3 if i % 2 == 0 else 1) for i, c in enumerate(reversed(value[:-1]))) + int(value[-1])) % 10 == 0)

def barcode_aliases(code):
    """GTIN representations may differ only by zero padding, never by nonzero digits."""
    if not isinstance(code, str) or not code.isascii() or not code.isdigit() or len(code) not in (8, 12, 13, 14):
        return [code]
    padded = code.zfill(14)
    return sorted({code, *(padded[-n:] for n in (8, 12, 13, 14) if not padded[:-n].strip('0'))})


def select_card(card, evidence, enrichments):
    quality = card.get('quality', {})
    if quality.get('review_hold_reasons') or quality.get('status') in ('hold', 'invalid'):
        return None, 'source_hold'
    if quality.get('identity_cluster'):
        return None, 'identity_unresolved'
    variants = [{**v, **{k: value for k, value in enrichments.get(v['source_record_id'], {}).items() if v.get(k) is None}}
                for v in card['variants']]
    values = {}
    for k in NUTRIENTS:
        known = {v[k] for v in variants if v.get(k) is not None}
        if any(isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x) or x < 0 or x > (950 if k == 'kcal' else 100) for x in known):
            return None, 'invalid_nutrition'
        if len(known) > 1:
            return None, 'conflicting_nutrition'
        values[k] = next(iter(known)) if known else None
    if any(values[k] is None for k in NUTRIENTS[:4]):
        return None, 'incomplete_kbju'
    codes = {v['barcode'] for v in variants if v.get('barcode')}
    if any(not valid_gtin(code) for code in codes):
        return None, 'invalid_barcode'
    if len({c.zfill(14) for c in codes}) > 1:
        return None, 'multiple_barcodes_need_variant_review'
    sources = []
    for v in variants:
        proof = evidence.get(v['source_record_id'], {})
        if proof.get('state') not in ('source_consistent', 'retained_source_consistent', 'recovered_consistent'):
            continue
        if not canonical_url(v['source_url']) or canonical_url(proof.get('source_url')) != canonical_url(v['source_url']):
            continue
        if proof.get('basis') != '100 g' or any(proof.get('nutrition', {}).get(k) != values[k] for k in NUTRIENTS[:4]):
            continue
        sources.append(dict(source_record_id=v['source_record_id'], store=v['store'], url=v['source_url'],
                            observed_date=v.get('observed_date'), checked_date=proof.get('checked_date'),
                            kind=proof.get('kind'), snapshot_sha256=proof.get('snapshot_sha256'), basis='100 g'))
    if not sources:
        return None, 'no_matching_source_evidence'
    if len(card.get('name', '')) > 200 or not card.get('name'):
        return None, 'invalid_product_name'
    manufacturers = {v['manufacturer'] for v in variants if v.get('manufacturer')}
    if len(manufacturers) > 1:
        return None, 'manufacturer_variant_unresolved'
    return dict(retail_key=card['id'], name=card['name'], brand=card.get('brand') or next((v['brand'] for v in variants if v.get('brand')), None),
                category=card.get('category'), manufacturer=next(iter(manufacturers)) if manufacturers else None,
                barcode=next(iter(codes)) if codes else None, **values, nutrition_basis='100 g',
                stores=sorted({s['store'] for s in sources}), sources=sources, review_state='source_checked'), None
