"""Conservative, source-backed storage/readiness facts. Storage and preparation are independent."""
import re

STORAGE = {'frozen', 'chilled', 'ambient'}
PREPARATION = {'raw', 'ready', 'requires_cooking'}
FROZEN = r'заморож|морожен|\b(?:быстро)?зам(?:\.|\b)|(?<![а-я])с(?:в)?/м(?![а-я])'


def _text(value):
    return ' '.join(str(value or '').lower().replace('ё', 'е').replace('−', '-').replace('–', '-').replace('—', '-').split())


def reviewed_product_states(sources):
    storage, preparation = set(), set()
    for source in sources or []:
        review = source.get('state_review') if isinstance(source, dict) else None
        if not isinstance(review, dict) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(review.get('checked_date', ''))) or not review.get('method'):
            continue
        if review.get('storage_state') in STORAGE:
            storage.add(review['storage_state'])
        if review.get('preparation_state') in PREPARATION:
            preparation.add(review['preparation_state'])
    if preparation == {'raw', 'requires_cooking'}:
        preparation = {'requires_cooking'}  # uncooked and requiring cooking are compatible facts
    return {'storage_state': next(iter(storage)) if len(storage) == 1 else None,
            'preparation_state': next(iter(preparation)) if len(preparation) == 1 else None,
            'state_conflict': len(storage) > 1 or len(preparation) > 1}


def state_search_aliases(sources):
    state = reviewed_product_states(sources)
    if state['state_conflict']:
        return []
    aliases = {'frozen': ['замороженный'], 'chilled': ['охлажденный'], 'ambient': []}.get(state['storage_state'], [])
    return [*aliases, *({'ready': ['готовый'], 'raw': ['сырой']}.get(state['preparation_state'], []))]


def classify_source_state(fields):
    """Only product-scoped fields. Never pass navigation, reviews or related products here."""
    title, storage, description, instructions = (_text(fields.get(k)) for k in ('title', 'storage', 'description', 'instructions'))
    # Conditions after opening/thawing do not describe the product sold to the user.
    storage = re.split(r'после\s+(?:вскрытия|открытия|размораживания|разморозки)|открыт[а-я]*\s+(?:пакет|упаковк|бутылк|банк)', storage)[0]
    # Some shops repeat cooking instructions inside the description.
    cooking_text = re.sub(r'^как приготовить\s*', '', instructions)
    if cooking_text:
        description = description.replace(cooking_text, '')
    result = {'storage_state': None, 'preparation_state': None, 'temperature_ranges_c': [], 'issues': []}
    ranges = []
    for m in re.finditer(r'\(?([+-]?\d+(?:[.,]\d+)?)\s*±\s*(\d+(?:[.,]\d+)?)\)?\s*°\s*[cс]', storage):
        value, tolerance = (float(m[i].replace(',', '.')) for i in (1, 2))
        ranges.append([value - tolerance, value + tolerance])
    for m in re.finditer(r'от\s*([+-]?\d+(?:[.,]\d+)?)\s*(?:[°cс]+)?\s*до\s*([+-]?\d+(?:[.,]\d+)?)', storage):
        if 'температур' in storage[max(0, m.start()-80):m.start()] or re.match(r'\s*[°cс]', storage[m.end():]):
            ranges.append([float(m[1].replace(',', '.')), float(m[2].replace(',', '.'))])
    minimum = re.search(r'мин(?:\.|имальная)?\s*температур[^0-9+\-]*([+-]?\d+(?:[.,]\d+)?)', storage)
    maximum = re.search(r'макс(?:\.|имальная)?\s*температур[^0-9+\-]*([+-]?\d+(?:[.,]\d+)?)', storage)
    minimum = minimum or re.search(r'температура\s+хранения\s+мин(?:\.|имальная)?[^0-9+\-]*([+-]?\d+(?:[.,]\d+)?)', storage)
    maximum = maximum or re.search(r'температура\s+хранения\s+макс(?:\.|имальная)?[^0-9+\-]*([+-]?\d+(?:[.,]\d+)?)', storage)
    if minimum and maximum:
        ranges.append([float(minimum[1].replace(',', '.')), float(maximum[1].replace(',', '.'))])
    ranges = [list(r) for r in dict.fromkeys(tuple(r) for r in ranges)]
    result['temperature_ranges_c'] = [r for r in ranges if r[0] <= r[1]]
    thermal = set()
    for low, high in ranges:
        if low > high:
            result['issues'].append('invalid_temperature_range')
        elif -80 <= low <= high <= -10:
            thermal.add('frozen')
        elif -4 <= low <= high <= 12:
            thermal.add('chilled')
        elif 0 <= low <= high <= 40 and high >= 15:
            thermal.add('ambient')
    frozen_title = re.search(r'заморож|\b(?:быстро)?зам(?:\.|\b)|(?<![а-я])с(?:в)?/м(?![а-я])|\bморожен(?:ый|ая|ые)\b|^(?:мороженое|пломбир|эскимо)\b', title)
    labelled = 'frozen' if frozen_title else 'chilled' if re.search(r'\bохлажден|\bохл(?:\.|\b)', title) else None
    known = thermal | ({labelled} if labelled else set())
    if len(known) == 1:
        result['storage_state'] = next(iter(known))
    elif len(known) > 1:
        result['issues'].append('storage_conflict')
    # A recipe for a side dish does not establish that the main product is cooked.
    product_title = re.split(r'\bдля\s+(?:жарк|варк|запек|тушен|приготовлен)', title)[0]
    ready = bool(re.search(r'\bготов(?:ый|ая|ое|ые)\b', product_title) and not re.search(r'к (?:приготовлению|жарке|варке|запеканию|тушению)', product_title))
    ready |= bool(re.search(r'(?<!не )готов(?:ый|ая|ое|ые|а|о|ы)?\s+к\s+употреблению|(?:продукт|блюдо|филе)\s+полностью\s+готов|(?:рис|гречка|каша|продукт|блюдо)\s+уже\s+приготовлен|приготовлен[а-я]*\s+(?:по\s+технологии|методом)\s+су[ -]?вид', description))
    ready |= bool(re.search(r'^(?:рис|гречка|каша|картофель|морковь|свекла|макароны)\s+(?:варен|отварн|запеч|тушен|жарен)', product_title))
    raw = bool(re.search(r'\bсыр(?:ой|ая|ое|ые)\b', product_title))
    needs_cooking = bool(re.search(r'полуфабрикат|для\s+(?:жарки|варки|запекания|тушения)|сухая\s+смесь', title))
    needs_cooking |= bool(re.search(r'готов[а-я]*\s+к\s+(?:жарке|варке|запеканию|тушению)', title))
    cookable = bool(re.search(r'^(?:филе|мясо|грудка|утка|куриц|рыба|котлет|рис\b|греч|крупа|макарон|лапша)', title))
    needs_cooking |= bool(cookable and re.search(r'до\s+полной\s+готовности|требует.{0,30}термическ|перед употреблением.{0,40}термическ', instructions))
    needs_cooking |= bool(cookable and re.search(r'\b(?:варите|отварите|жарьте)\b', instructions))
    needs_cooking |= bool(re.search(r'\bкрупа\b|шлифованный\s+белый\s+рис|\bсух(?:ая|ой)\s+(?:рис|смесь)', title+' '+description) and not ready)
    if ready and (raw or needs_cooking):
        result['issues'].append('preparation_conflict')
    elif ready:
        result['preparation_state'] = 'ready'
    elif needs_cooking:
        result['preparation_state'] = 'requires_cooking'
    elif raw:
        result['preparation_state'] = 'raw'
    return result
