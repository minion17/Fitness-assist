"""Product search the way people type: word stems ("огурец" → "Огурцы"), everyday words ("картошка" → "Картофель"),
the wrong keyboard layout ("ucbxrf" → "гречка"), Latin brands ("activia" → "Активиа") and typos ("гричка" → "Гречка")."""
import re
import json
from pathlib import Path
from difflib import SequenceMatcher

# Endings that change between "огурец / огурцы", "яблоко / яблоки", "гречку / гречка", "свежие / свежий"
ENDINGS = ("ами", "ями", "ого", "его", "ому", "ему", "ыми", "ими", "ов", "ев", "ей", "ам", "ям", "ах", "ях", "ой", "ий", "ый",
           "ая", "яя", "ое", "ее", "ые", "ие", "ую", "юю", "ец", "ок", "ек", "а", "я", "о", "е", "ы", "и", "у", "ю", "ь", "й")

# Everyday word -> the words the catalog uses (each searched by its stem too). Written without "ё".
SYNONYMS = {
    # Lookup aliases only: a renamed brand does not imply identical recipes.
    "активиа": ["актибио"], "activia": ["активиа", "актибио"],
    "йогурт": ["биойогурт"], "сгущенка": ["сгущенное"],
    "картошка": ["картофель"], "картоха": ["картофель"], "картошечка": ["картофель"], "пюрешка": ["пюре"],
    "помидорка": ["помидор"], "помидорки": ["помидор"],
    "огурчик": ["огурец"], "огурчики": ["огурец"], "морковка": ["морковь"], "капустка": ["капуста"],
    "лучок": ["лук"], "чесночок": ["чеснок"], "зелень": ["укроп", "петрушка"],
    "яблочко": ["яблоко"], "мандаринка": ["мандарин"], "клубничка": ["клубника"], "вишенка": ["вишня"], "бананчик": ["банан"],
    "минералка": ["минеральная"], "минералочка": ["минеральная"], "газировка": ["лимонад", "кола"],
    "кола": ["кока-кола"], "пепси": ["кола"], "энергос": ["энергетик"], "энергетос": ["энергетик"],
    "пивас": ["пиво"], "пивко": ["пиво"], "винишко": ["вино"], "водочка": ["водка"], "кофеек": ["кофе"],
    "капучинка": ["капучино"], "чаек": ["чай"], "морсик": ["морс"], "компотик": ["компот"],
    "черный": ["ржаной", "бородинский", "дарницкий"], "белый": ["пшеничный", "батон"], "хлебушек": ["хлеб"], "булка": ["батон", "булочка"],
    "кура": ["курица"], "курочка": ["курица"], "курица": ["куриный"], "куриный": ["курица"], "куриная": ["курица"], "куриное": ["курица"],
    "грудка": ["филе"], "филе": ["грудка"], "говядинка": ["говядина"], "свининка": ["свинина"], "фаршик": ["фарш"],
    "колбаска": ["колбаса"], "сосиска": ["сосиски"], "сарделька": ["сардельки"],
    "котлетка": ["котлета"], "котлетки": ["котлета"], "пельмешки": ["пельмени"], "пельмеши": ["пельмени"],
    "варенички": ["вареники"], "блинчик": ["блины"], "блинчики": ["блины"], "оладушки": ["оладьи"], "оладушек": ["оладьи"],
    "сырнички": ["сырники"], "шаверма": ["шаурма"], "шаурма": ["шаверма"], "шавуха": ["шаурма"], "бутер": ["бутерброд"],
    "гречка": ["гречневая"], "гречневая": ["гречка"], "овсянка": ["овсяная", "овсяные"], "геркулес": ["овсяные"],
    "манка": ["манная"], "пшенка": ["пшенная"], "перловка": ["перловая"], "макарошки": ["макароны"], "рисик": ["рис"],
    "творожок": ["творог"], "молочко": ["молоко"], "кефирчик": ["кефир"], "йогуртик": ["йогурт"], "сметанка": ["сметана"],
    "маслице": ["масло"], "яичко": ["яйцо"], "яички": ["яйцо"],
    "печенька": ["печенье"], "печеньки": ["печенье"], "конфетка": ["конфеты"], "шоколадка": ["шоколад"],
    "мороженка": ["мороженое"], "мороженное": ["мороженое"], "тортик": ["торт"], "пироженка": ["пирожное"],
    "салатик": ["салат"], "супчик": ["суп"], "борщик": ["борщ"], "кашка": ["каша"], "протеинка": ["протеин"], "протик": ["протеин"],
    "орешки": ["орех"], "семки": ["семечки"], "сухарики": ["сухари"],
    "паста": ["макароны"],
}

# Search spelling aliases, not assertions that different brands or recipes are identical.
SEARCH_ALIASES = json.loads((Path(__file__).resolve().parents[2] / 'content/products/search-aliases.json').read_text(encoding='utf-8'))

# The commonest foods typed in English: checked before the keyboard-layout and transliteration guesses
# ("rice" is not «Рикотта»).
ENGLISH = {
    "rice": "рис", "chicken": "курица", "egg": "яйцо", "eggs": "яйцо", "milk": "молоко", "banana": "банан", "apple": "яблоко",
    "oatmeal": "овсянка", "oats": "овсяные", "coffee": "кофе", "tea": "чай", "cheese": "сыр", "bread": "хлеб",
    "potato": "картофель", "potatoes": "картофель", "beef": "говядина", "pork": "свинина", "fish": "рыба", "salmon": "лосось",
    "tuna": "тунец", "yogurt": "йогурт", "yoghurt": "йогурт", "butter": "масло", "pasta": "макароны", "buckwheat": "гречка",
    "cottage": "творог", "kefir": "кефир", "water": "вода", "juice": "сок", "sugar": "сахар", "honey": "мед", "nuts": "орех",
    "chocolate": "шоколад", "cookies": "печенье", "salad": "салат", "soup": "суп", "beer": "пиво", "wine": "вино",
    "tomato": "помидор", "cucumber": "огурец", "carrot": "морковь", "orange": "апельсин", "avocado": "авокадо",
    "protein": "протеин", "turkey": "индейка", "shrimp": "креветки", "pizza": "пицца", "burger": "бургер",
}

EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`"
RU = "йцукенгшщзхъфывапролджэячсмитьбюе"
LAYOUT = str.maketrans(EN, RU)
TRANSLIT = [("shch", "щ"), ("sch", "щ"), ("zh", "ж"), ("kh", "х"), ("ts", "ц"), ("ch", "ч"), ("sh", "ш"), ("yu", "ю"),
            ("ya", "я"), ("yo", "е"), ("ck", "к"), ("ph", "ф"), ("oo", "у"), ("ee", "и"), ("x", "кс"), ("w", "в")]
LETTERS = dict(zip("abcdefghijklmnopqrstuvyz", "абкдефгхийклмнопкрстувыз"))
LETTER = "0-9a-zа-я"
FROZEN_PATTERN = r"заморож|морожен|\b(?:быстро)?зам(?:\.|\b)|(?<![а-я])с(?:в)?/м(?![а-я])"
PREPARED_VEGETABLE_PATTERN = r'^(?:морковь\b.*по[ -]корейски|капуста\b.*\bкимчи\b)'
ICE_CREAM_WORDS = {'мороженое', 'мороженное', 'мороженка'}
COOKED_PATTERN = r"\bготов|отвар|варен|запеч|жарен|тушен|\bсу[ -]?вид"


def norm(q: str) -> str:
    return q.lower().replace("ё", "е")


def stem(w: str) -> str:
    for e in ENDINGS:
        if w.endswith(e) and len(w) - len(e) >= 3:
            return w[: -len(e)]
    return w


def stems(q: str) -> list[str]:
    """Every word of the query must appear, by its stem: "огурец" finds "Огурцы свежие", "сыр гауда" finds "Сыр Гауда"."""
    return [stem(w) for w in q.split()]


def translit(w: str) -> str:
    for lat, cyr in TRANSLIT:
        w = w.replace(lat, cyr)
    return "".join(LETTERS.get(c, c) for c in w)


def variants(word: str) -> list[str]:
    """The word as typed, its everyday synonyms, and for Latin input the wrong layout and a transliteration."""
    key = word if word in SYNONYMS or len(word) < 5 else max((k for k in SYNONYMS if k[:1] == word[:1]), key=lambda k: similar(word, k), default=word)
    if similar(word, key) < 0.85:
        key = word
    out = [word, key, *SYNONYMS.get(key, []), *SEARCH_ALIASES.get(word, [])]
    out += [v for k, values in SEARCH_ALIASES.items() if stem(k) == stem(word) for v in values]
    if word not in ICE_CREAM_WORDS and re.search(FROZEN_PATTERN, word):
        out += ['заморож', 'быстрозам', 'зам.', 'с/м', 'св/м']
    if re.fullmatch(r"\d+[.,]\d+%?", word):
        out += [word.replace(',', '.'), word.replace('.', ',')]
    if word in ENGLISH:
        return list(dict.fromkeys([word, ENGLISH[word], *SYNONYMS.get(ENGLISH[word], [])]))
    if re.fullmatch(r"[a-z\[\];',.`]+", word):
        out += [word.translate(LAYOUT), translit(word)]
    return list(dict.fromkeys(out))


def alternatives(q: str) -> list[list[str]]:
    """Per query word, the stems any of which must start a word of the product ("картошка" → картошк | картофел)."""
    return [list(dict.fromkeys(stem(v) for v in variants(w))) for w in query_words(q)]


def first_words(q: str) -> list[str]:
    """The first query word with its synonyms, whole: ranks "Картофель" above "Пирожное картошка"."""
    return [v for w in query_words(q)[:1] for v in variants(w)]


def query_words(q: str) -> list[str]:
    """Preserve decimal percentages and numeric identifiers; punctuation isn't a word."""
    return re.findall(r"[a-z]+(?:[\[\];',`][a-z]+)+|[a-zа-я0-9]+(?:[.,]\d+)?%?", norm(q))


def fat_percentage(q: str) -> str | None:
    """A small unqualified number in a dairy query denotes label fat, not grams of fat/100g."""
    dairy = re.search(r"\b(?:молок|творог|кефир|сметан|сливк|сыр\b|йогурт)", norm(q))
    if not dairy:
        return None
    if re.search(r'\d+(?:[.,]\d+)?\s*[-–]\s*\d+(?:[.,]\d+)?\s*%', norm(q)):
        return None  # a variable-fat range is a label, not one exact percentage
    # A declared percentage wins over age, maturity or the number of cheese balls.
    explicit = list(re.finditer(r"(?<![\d.,])\d+(?:[.,]\d+)?\s*%", norm(q)))
    candidates = explicit or re.finditer(r"(?<![\d.,])\d+(?:[.,]\d+)?\s*%?(?![\d.,])", norm(q))
    for match in candidates:
        if re.match(r'\s*(?:кг|гр|г|мл|л|шт|мес(?:яц[а-я]*)?|лет|год[а-я]*|шарик[а-я]*)(?![а-я])', norm(q)[match.end():]):
            continue
        value = match[0].strip().rstrip('%').strip().replace(',', '.')
        if float(value) <= 100:
            return str(float(value)).removesuffix('.0')
    return None


def literal_product_match(q: str, name: str, brand: str | None = None) -> bool:
    """A label copied in full is an identity request, not a generic ingredient/state request.

    Also accept precisely the word-boundary truncation required by the API's 100-character limit.
    A short prefix (e.g. 'рис готовый') never bypasses semantic filters.
    """
    query = norm(q).strip()
    names = {norm(name).strip(), norm(name + ' ' + (brand or '')).strip()}
    return query in names or (len(query) >= 60 and any(
        len(value) > 100 and value[:100].rsplit(' ', 1)[0] == query for value in names))


def fat_pattern(value: str) -> str:
    whole, _, fraction = value.partition('.')
    number = re.escape(whole) + (r"[.,]" + re.escape(fraction) + r"0*" if fraction else r"(?:[.,]0+)?")
    return r"(^|[^0-9.,])" + number + r"\s*%"


def matching_query(q: str) -> str:
    """Match fat separately; preserve coffee's explicit 'без сахара' qualifier."""
    # A diary weight is a serving; only explicit packaging language constrains pack size.
    quantity_free = re.sub(r'(?<![\d.,])\d+(?:[.,]\d+)?\s*(?:кг|гр|г|мл|л|шт)(?![а-я])', '', norm(q))
    quantity_free = re.sub(r'\b(?:упаковка|фасовка|пачка|бутылка)\b', '', quantity_free)
    if re.search(r'овсян|кокос|миндаль|соев|растительн|nemoloko|немолоко|alpro', quantity_free):
        quantity_free = re.sub(r'\bмолоко\b', 'напиток', quantity_free)
    quantity_free = re.sub(r'\b(?:сырая|сырой|сырое)\b', '', quantity_free)
    quantity_free = re.sub(r'\b(?:свежий|свежая|свежее|свежие|сухой|сухая|сухое|сухие)\b', '', quantity_free)
    if re.match(r'^вода\b', quantity_free):
        quantity_free = re.sub(r'\bбез газа\b', 'негазированная', quantity_free)
    if re.match(r'^снежок\b', quantity_free):
        quantity_free = re.sub(r'\bнапиток\b', '', quantity_free)
    if re.search(r'в собственном соку|в сиропе', quantity_free):
        quantity_free = re.sub(r'\bконсервированн(?:ый|ая|ое|ые)\b', '', quantity_free)
    if re.match(r'^(?:кофе|чай)\b', quantity_free):
        quantity_free = re.sub(r'\bготовый\b', '', quantity_free)
    if 'alpro' in quantity_free and re.search(r'миндаль', quantity_free):
        quantity_free = re.sub(r'\bбез сахара\b', 'no sugars', quantity_free)
    if 'matti' in quantity_free:
        quantity_free = re.sub(r'\bгранола\b', 'мюсли', quantity_free)
    if re.match(r'^салат\b', quantity_free):
        quantity_free = re.sub(r'\bготовый\b', '', quantity_free)
    if re.match(r'^торт\b', quantity_free):
        quantity_free = re.sub(r'\bготовый\b', '', quantity_free)
    quantity_free = re.sub(r'\bготов(?:ый|ая|ое|ые)\b', '', quantity_free)
    words = query_words(quantity_free)
    if fat_percentage(q) is not None:
        words = [w for w in words if not re.fullmatch(r"\d+(?:[.,]\d+)?%?", w) or float(w.rstrip('%').replace(',', '.')) > 100]
    if words and words[0] == 'чай':
        words = query_words(re.sub(r"\bбез\s+сахара\b", '', ' '.join(words)))
    return ' '.join(words)


# These nouns are frequently mistaken for an ingredient or a completely different food.
# Other searches remain broad (for example, 'мёд и фундук' in an explicitly requested cookie).
SUBJECTS = {
    **{word: r'^(?:мороженое\b|пломбир\b|эскимо\b|сорбет\b)' for word in ICE_CREAM_WORDS},
    'тыква': r'^тыкв[аы]\b',
    'мед': r'^(?:мед\b|крем[ -]мед\b)',
    'хлеб': r'^(?:(?:(?:бездрожжевой|цельнозерновой|ржаной|пшеничный)\s+)?хлеб\b(?!\s+мясн)|батон\b|лаваш\b|чиабатт|пита\b|лепешк)',
    'семга': r'^(?:семг|лосос|филе (?:семг|лосос))',
    'лосось': r'^(?:семг|лосос|филе (?:семг|лосос))',
    'овсянка': r'^(?:каша|овсян|хлопья\b(?:(?!кукуруз|рисов|гречнев|пшенич|ржан).)*\bовсян|геркулес)',
    'моцарелла': r'^(?:сыр\b|моцарелл)',
    'малина': r'^малин', 'ежевика': r'^ежевик', 'черника': r'^черник',
    'булочка': r'^(?:булоч|сдоб|выпеч|улитк)',
    'картофель': r'^(?:картофел|пюре картоф)',
    'котлеты': r'^(?:котлет|биточ)',
    'ячневая': r'^(?:крупа\s+)?ячнев',
    'снежок': r'^снежок\b',
    'яйцо': r'^яйц', 'яйца': r'^яйц',
    'банан': r'^банан', 'груша': r'^груш', 'яблоко': r'^яблок',
    'нектарин': r'^нектарин', 'персик': r'^персик', 'клубника': r'^клубник',
    'минтай': r'^(?:минтай|филе минтая)',

    'сахар': r'^(?:сахар\b|сахар-песок|сахарный песок)',
    'соль': r'^(?:(?:поваренная|морская|пищевая)\s+)?соль\b',
    'сушки': r'^(?:мини[ -])?сушки\b',
    'латте': r'^(?:кофе\s+)?латте\b',
    'компот': r'^компот\b', 'борщ': r'^борщ\b', 'омлет': r'^омлет\b',
    'блины': r'^блин', 'сырники': r'^сырник', 'пицца': r'^пицц', 'хумус': r'^хумус\b',
    'горчица': r'^(?:столовая\s+)?горчица\b', 'бекон': r'^(?:свиной\s+)?бекон\b',
    'кофе': r'^(?:натуральный\s+)?кофе\b', 'чай': r'^(?:(?:(?:черный|зеленый|белый|красный|желтый|травяной|фруктовый)\s+)?чай\b|напиток\s+чайный\b)',
    'кола': r'^(?:(?:напиток|газированный|безалкогольный|добрый)\b.*)?(?:кола|cola)\b',
}


def candidate_allowed(q: str, name: str, *, storage_state=None, preparation_state=None, state_conflict=False) -> bool:
    """Apply hard requested properties after both literal search and typo fallback."""
    text = norm(name)
    words = query_words(q)
    if not words:
        return False
    state_request = re.search(FROZEN_PATTERN + r'|\b(?:свеж|готов|сырой|сырая|сырое|сух|охлажден)', norm(q))
    if state_conflict and state_request:
        return False
    if re.search(r'\bохлажден', norm(q)) and storage_state and storage_state != 'chilled':
        return False
    if preparation_state == 'ready' and re.search(r'\b(?:сырой|сырая|сырое|свеж(?:ий|ая|ее|ие)|сух(?:ой|ая|ое|ие))\b', norm(q)):
        return False
    if storage_state == 'frozen' and re.search(r'\b(?:свеж(?:ий|ая|ее|ие)|сух(?:ой|ая|ое|ие))\b', norm(q)):
        return False
    if words[0] in ('кофе','чай') and 'готовый' in words and preparation_state != 'ready' and not re.search(r'горяч|готов|завар|американо|эспрессо', text):
        return False
    if not (set(words) & ICE_CREAM_WORDS) and re.search(FROZEN_PATTERN, norm(q)) and (storage_state != 'frozen' if storage_state else not re.search(FROZEN_PATTERN, text)):
        return False
    if re.search(r'\bготов(?:ый|ая|ое|ые)\b', norm(q)):
        ready = COOKED_PATTERN + (r'|горяч|завар|американо|эспрессо' if words[0] in ('кофе','чай') else '')
        ready_by_type = re.search(r'^(?:торт\b|салат\b.*\b(?:цезарь|оливье|винегрет|мимоза|греческий)\b)', text)
        if preparation_state and preparation_state != 'ready':
            return False
        if preparation_state != 'ready' and not re.search(ready, text) and not ready_by_type and not re.search(PREPARED_VEGETABLE_PATTERN, text):
            return False
    if re.search(r'\bсвеж(?:ий|ая|ее|ие)\b', norm(q)) and (re.search(FROZEN_PATTERN, text) or re.search(COOKED_PATTERN, text) or re.search(PREPARED_VEGETABLE_PATTERN, text) or re.search(r'сушен|вялен|консерв|сироп|марин(?:ад|ован)|солен|квашен|копчен|протерт|\bс\s+сахар', text)):
        return False
    if re.search(r'\bсух(?:ой|ая|ое|ие)\b', norm(q)):
        if re.search(FROZEN_PATTERN, text) or re.search(COOKED_PATTERN, text):
            return False
        if not re.search(r'\bсух(?:ой|ая|ое|ие)\b', text) and re.search(r'гарнир|купеческ|с овощ|с гриб', text):
            return False
    if words[0] in ('малина','ежевика','черника','клубника') and re.search(r'шоколад|сироп', text) and not re.search(r'шоколад|сироп', norm(q)):
        return False
    if re.search(r'копчен', norm(q)) and not re.search(r'копчен', re.sub(r'копчен\w*\s+паприк\w*', '', text)):
        return False
    fat = fat_percentage(q)
    if fat is not None and not re.search(fat_pattern(fat), text):
        return False
    if re.search(r'\b(?:упаковка|фасовка|пачка|бутылка)\b', norm(q)):
        for amount, unit in re.findall(r'(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(кг|гр|г|мл|л|шт)(?![а-я])', norm(q)):
            wanted = float(amount.replace(',', '.')) * (1000 if unit in ('кг', 'л') else 1)
            family = 'mass' if unit in ('кг','гр','г') else 'volume' if unit in ('мл','л') else 'pieces'
            quantities = re.findall(r'(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(кг|гр|г|мл|л|шт)(?![а-я])', text)
            if not any((('mass' if u in ('кг','гр','г') else 'volume' if u in ('мл','л') else 'pieces') == family)
                       and abs(float(a.replace(',', '.')) * (1000 if u in ('кг','л') else 1) - wanted) < 0.0001 for a,u in quantities):
                return False
    # State qualifiers may precede the food: 'свежий лосось' still means salmon, not caviar.
    states = {'свежий', 'свежая', 'свежее', 'свежие', 'сырой', 'сырая', 'сырое', 'сухой', 'сухая', 'сухое', 'сухие'}
    first = next((w for w in words if w not in states), words[0])
    if first in SUBJECTS and not re.search(SUBJECTS[first], text):
        return False
    if first in ('скайр', 'skyr') and not re.search(r'\b(?:скайр|skyr)\b', text):
        return False
    if {'томатная', 'паста'}.issubset(words) and not re.search(r'^(?:паста томатная|томатная паста)\b', text):
        return False
    if {'соевый', 'соус'}.issubset(words) and not re.search(r'^(?:соус соевый|соевый соус)\b', text):
        return False
    if re.search(r'грудк|\bфиле\b', norm(q)) and not re.search(r'сосиск|колбас|ветчин|фарш', norm(q)):
        if re.search(r'^(?:сосиск|колбас|ветчин|фарш)', text):
            return False
    if any(w.startswith(('варен', 'отварн')) for w in words):
        if not re.search(r'\b(?:варен|отварн)', text) or (re.search(r'копчен|сыровял', text) and not re.search(r'копчен|сыровял', norm(q))):
            return False
    if any(w.startswith('запеч') for w in words) and not re.search(r'\bзапеч', text):
        return False
    if any(w.startswith('сырой') or w.startswith('сырая') or w.startswith('сырое') for w in words):
        if re.search(COOKED_PATTERN, text) or re.search(r'копчен|гриль|кляр|паниров|марин(?:ад|ован)|солен|вялен|консерв|собственном соку', text):
            return False
    if words[0] in ('кофе', 'чай') and 'без сахара' in norm(q):
        if re.search(r'с\s+сахар|сладк|сироп', text):
            return False
    return True


def relevance_tier(q: str, name: str) -> tuple[int, int]:
    """Prefer the actual food and its ordinary state; stable SQL ranking keeps history within tiers."""
    text = norm(name)
    groups = alternatives(matching_query(q))
    starts = bool(groups and any(re.match(r'^' + re.escape(a), text) for a in groups[0]))
    # Default meat, fish, eggs, produce and dry staples should precede smoked/ready/marinated versions.
    plain_query = norm(q)
    preparation = r'варен|отварн|запеч|копчен|жарен|гриль|марин(?:ад|ован)|солен|вялен|соус|собственном соку|кляр|паниров|сушен|сироп|кимчи|квашен|шоколад|с овощ|с гриб|гарнир|купеческ'
    if re.search(r'сельд|семг|лосос|скумбр|форел', plain_query) and not re.search(r'сыр(?:ой|ая|ое)', plain_query):
        preparation = preparation.replace('|солен', '')
    staple = re.search(r'банан|рис\b|говядин|яйц|индей|кури|грудк|филе|греч|булгур|чечевиц|нут\b|морков|помидор|томат|апельсин|баклажан|минтай|скумбр|капуст|персик|абрикос|малина|клубника', plain_query)
    processed = bool(staple and not re.search(preparation, plain_query) and re.search(preparation, text))
    if 'яйц' in plain_query and 'перепел' not in plain_query and 'перепел' in text:
        processed = True
    return int(not starts), int(processed)


def word_start(column, stem_: str):
    """`column` has a word starting with `stem_` ("огур" matches "Огурцы", not "йогурт")."""
    return column.op("~")(rf"(^|[^{LETTER}])" + re.escape(stem_))


def starts_with_word(column, word: str):
    return column.op("~")(rf"^{re.escape(word)}([^{LETTER}]|$)")


def has_word(column, word: str):
    return column.op("~")(rf"(^|[^{LETTER}]){re.escape(word)}([^{LETTER}]|$)")


def typo_pool(column, word: str):
    """Products with a word of about the same length and the same first letter: where a typo of `word` could be."""
    n = len(word)
    return column.op("~")(rf"(^|[^{LETTER}]){re.escape(word[0])}[{LETTER}]{{{max(n - 3, 1)},{n}}}([^{LETTER}]|$)")


SOUNDS = str.maketrans("оеяэы", "аиииы")  # unstressed vowels as spoken: "малако" ~ "молоко", "кифир" ~ "кефир"


def similar(a: str, b: str) -> float:
    return SequenceMatcher(None, a.translate(SOUNDS), b.translate(SOUNDS)).ratio()


def fuzzy_match(words: list[str], text: str, cutoff: float = 0.75) -> float:
    """How well every query word matches some word of `text`, a typo allowed ("гричка" ~ "гречка"); 0 if one doesn't."""
    names = re.findall(rf"[{LETTER}]+", text)
    total = 0.0
    for w in words:
        # a typo keeps the first letter: else "жареная" ~ "кореновки", "картошка" ~ "коровка"
        best = max((1.0 if n.startswith(stem(w)) else similar(w, n) if n[:1] == w[:1] else 0.0 for n in names), default=0.0)
        if best < cutoff:
            return 0.0
        total += best
    return total / len(words)
