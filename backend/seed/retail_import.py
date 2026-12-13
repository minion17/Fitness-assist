"""Explicit local-only import of a gated source-checked retail snapshot. Never run at startup."""
import argparse
import asyncio
import json
import math
from pathlib import Path
from urllib.parse import urlsplit
from sqlalchemy import select
from sqlalchemy.engine import make_url
from backend.core.product_state import state_search_aliases
from backend.core.retail_selection import NUTRIENTS, valid_gtin
from backend.database.models import Product


def validate(rows):
    keys=set();names=set();barcodes=set()
    for r in rows:
        if r.get('review_state')!='source_checked' or r.get('nutrition_basis')!='100 g' or not r.get('sources'):
            raise ValueError('Missing source review or nutrition basis')
        hosts={'Магнит':'magnit.ru','Перекрёсток':'perekrestok.ru','Пятёрочка':'5ka.ru','ВкусВилл':'vkusvill.ru','Лента':'lenta.com','Дикси':'dixy.ru','Яндекс Лавка':'lavka.yandex.ru','DopDrops':'dopdrops.ru','Купер / АШАН':'kuper.ru','Купер / Перекрёсток':'kuper.ru','Сойка':'shop.soyka.ru','Яндекс Лавка / Яндекс Маркет':'market.yandex.ru'}
        for source in r['sources']:
            url=urlsplit(source.get('url',''))
            if url.scheme!='https' or (url.hostname or '').removeprefix('www.')!=hosts.get(source.get('store')) or source.get('basis')!='100 g':
                raise ValueError('Untrusted source URL or basis')
        aliases=r.get('search_aliases',[])
        if not isinstance(aliases,list) or len(aliases)>20 or any(not isinstance(a,str) or not a.strip() or len(a)>120 for a in aliases):
            raise ValueError('Invalid reviewed search aliases')
        for key,limit in [('brand',100),('manufacturer',250),('category',100)]:
            if r.get(key) is not None and (not isinstance(r[key],str) or len(r[key])>limit):raise ValueError('Invalid product metadata')
        if not r.get('retail_key') or len(r['retail_key'])>64 or not r.get('name') or len(r['name'])>200:
            raise ValueError('Invalid product identity')
        for k in NUTRIENTS:
            v=r.get(k)
            if v is None and k in NUTRIENTS[:4]:raise ValueError('Incomplete KBJU')
            if v is not None and (isinstance(v,bool) or not isinstance(v,(int,float)) or not math.isfinite(v) or not 0<=v<=(950 if k=='kcal' else 100)):
                raise ValueError('Invalid nutrient')
        if r['retail_key'] in keys or (r['name'],r.get('brand')) in names:raise ValueError('Duplicate identity in snapshot')
        keys.add(r['retail_key']);names.add((r['name'],r.get('brand')))
        code=r.get('barcode')
        if code and (not valid_gtin(code) or code.zfill(14) in barcodes):raise ValueError('Invalid or duplicate barcode')
        if code:barcodes.add(code.zfill(14))


def apply_review(rows, review):
    """Compose a reviewed revision with the full snapshot, never import a partial update as the catalogue."""
    if not isinstance(review, dict) or set(review) - {'updates', 'hold_keys'}:
        raise ValueError('Invalid review document')
    updates, holds = review.get('updates', []), review.get('hold_keys', [])
    if not isinstance(updates, list) or not isinstance(holds, list) or any(not isinstance(k, str) for k in holds):
        raise ValueError('Invalid review lists')
    validate(rows)
    validate(updates)
    bykey = {r['retail_key']: r for r in rows}
    revised = {r['retail_key']: r for r in updates}
    if len(set(holds)) != len(holds) or set(revised) & set(holds) or (set(revised) | set(holds)) - set(bykey):
        raise ValueError('Unknown, duplicate or overlapping review keys')
    result = [revised.get(r['retail_key'], r) for r in rows if r['retail_key'] not in holds]
    validate(result)
    return result


def import_products(session,rows):
    validate(rows)  # Validate the entire snapshot before modifying any row.
    active={r['retail_key'] for r in rows};result=dict(added=0,updated=0,unchanged=0,hidden=0,conflicts=0)
    existing=list(session.scalars(select(Product).where(Product.owner_user_id.is_(None))))
    bykey={p.retail_key:p for p in existing if p.retail_key};byname={(p.name,p.brand):p for p in existing};bycode={p.barcode.zfill(14):p for p in existing if p.barcode}
    for p in bykey.values():
        if p.retail_key not in active and p.retail_searchable:p.retail_searchable=False;result['hidden']+=1
    for r in rows:
        p=bykey.get(r['retail_key']) or byname.get((r['name'],r.get('brand')))
        name_occupied=byname.get((r['name'],r.get('brand')))
        code=r.get('barcode');occupied=bycode.get(code.zfill(14)) if code else None
        if (name_occupied is not None and p is not None and name_occupied is not p) or (occupied is not None and occupied is not p) or (p is not None and (any(getattr(p,k)!=r[k] for k in NUTRIENTS[:4]) or (p.retail_key and p.retail_key!=r['retail_key']) or (p.barcode and code and p.barcode.zfill(14)!=code.zfill(14)) or any(getattr(p,k) is not None and r.get(k) is not None and getattr(p,k)!=r[k] for k in (*NUTRIENTS[4:],'manufacturer')))):
            if p is not None and p.retail_key:p.retail_searchable=False
            result['conflicts']+=1;continue
        is_new=p is None
        before=None if is_new else tuple(getattr(p,k) for k in ('name','category','search_text','retail_key','retail_searchable','retail_sources','nutrition_basis','manufacturer',*NUTRIENTS[4:],'barcode'))
        if p is None:
            p=Product(name=r['name'],brand=r.get('brand'),category=r.get('category'),**{k:r[k] for k in NUTRIENTS[:4]})
            session.add(p);result['added']+=1
        old_name=(p.name,p.brand)
        p.name=r['name'];p.category=r.get('category')
        p.search_text=(' '.join([r['name'],r.get('brand') or '',*r.get('search_aliases',[]),*state_search_aliases(r['sources'])])).lower().replace('ё','е')
        p.retail_key=r['retail_key'];p.retail_searchable=True;p.retail_sources=r['sources'];p.nutrition_basis='100 g'
        if p.manufacturer is None:p.manufacturer=r.get('manufacturer')
        for k in NUTRIENTS[4:]:
            if getattr(p,k) is None:setattr(p,k,r.get(k))
        if not p.barcode:p.barcode=code
        if not is_new:
            after=tuple(getattr(p,k) for k in ('name','category','search_text','retail_key','retail_searchable','retail_sources','nutrition_basis','manufacturer',*NUTRIENTS[4:],'barcode'))
            result['unchanged' if before==after else 'updated']+=1
        bykey[p.retail_key]=p
        if byname.get(old_name) is p:byname.pop(old_name)
        byname[(p.name,p.brand)]=p
        if p.barcode:bycode[p.barcode.zfill(14)]=p
    session.flush()
    return result


async def main():
    parser=argparse.ArgumentParser();parser.add_argument('input',type=Path);parser.add_argument('--supplement',type=Path,action='append',default=[]);parser.add_argument('--review',type=Path,action='append',default=[]);parser.add_argument('--apply',action='store_true');args=parser.parse_args()
    rows=[]
    for path in [args.input,*args.supplement]:
        part=json.loads(path.read_text(encoding='utf-8'))
        if not isinstance(part,list):raise ValueError('Snapshot must be a product list')
        rows.extend(part)
    for path in args.review:rows=apply_review(rows,json.loads(path.read_text(encoding='utf-8')))
    validate(rows)
    if not args.apply:print(json.dumps({'valid_products':len(rows),'applied':False}));return
    if not rows:raise SystemExit('Refusing to apply an empty search snapshot')
    from backend.core.config import settings
    url=make_url(settings.database_url)
    if url.host not in ('localhost','127.0.0.1','::1') or not (url.database or '').startswith('setly_quality_'):
        raise SystemExit('Apply is restricted to an isolated local setly_quality_* database')
    from backend.database.db import SessionLocal,init_db,engine
    await init_db()
    async with SessionLocal() as s:
        result=await s.run_sync(lambda sync:import_products(sync,rows));await s.commit()
    await engine.dispose();print(json.dumps(result,ensure_ascii=False))

if __name__=='__main__':asyncio.run(main())
