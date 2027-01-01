"""Product search the way people type: word stems ("огурец" → "Огурцы"), everyday words ("картошка" → "Картофель"),
the wrong keyboard layout ("ucbxrf" → "гречка"), Latin brands ("activia" → "Активиа") and typos ("гричка" → "Гречка")."""
import re
from difflib import SequenceMatcher

# Endings that change between "огурец / огурцы", "яблоко / яблоки", "гречку / гречка", "свежие / свежий"
ENDINGS = ("ами", "ями", "ого", "его", "ому", "ему", "ыми", "ими", "ов", "ев", "ей", "ам", "ям", "ах", "ях", "ой", "ий", "ый",
           "ая", "яя", "ое", "ее", "ые", "ие", "ую", "юю", "ец", "ок", "ек", "а", "я", "о", "е", "ы", "и", "у", "ю", "ь", "й")

# Everyday word -> the words the catalog uses (each searched by its stem too). Written without "ё".
SYNONYMS = {
    "картошка": ["картофель"], "картоха": ["картофель"], "картошечка": ["картофель"], "пюрешка": ["пюре"],
    "томат": ["помидор"], "томаты": ["помидор"], "помидорка": ["помидор"], "помидорки": ["помидор"],
    "огурчик": ["огурец"], "огурчики": ["огурец"], "морковка": ["морковь"], "капустка": ["капуста"],
    "лучок": ["лук"], "чесночок": ["чеснок"], "зелень": ["укроп", "петрушка"],
    "яблочко": ["яблоко"], "яблоко": ["яблочный", "яблочная"], "мандаринка": ["мандарин"], "клубничка": ["клубника"], "клубника": ["клубничный", "клубничная"], "ягодные": ["ягоды", "ягодами"], "вишенка": ["вишня"], "бананчик": ["банан"],
    "минералка": ["минеральная"], "минералочка": ["минеральная"], "газировка": ["лимонад", "кола"],
    "энергос": ["энергетик"], "энергетос": ["энергетик"],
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
    "спагетти": ["макароны"], "экстра": ["extra"], "сгущенка": ["сгущенное", "сгущенкой"], "паста": ["макароны"], "вермишель": ["макароны"], "лапша": ["макароны"],
}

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
    "protein": "протеин", "bar": "батончик", "collagen": "коллаген", "creatine": "креатин", "turkey": "индейка", "shrimp": "креветки", "pizza": "пицца", "burger": "бургер",
}

EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`"
RU = "йцукенгшщзхъфывапролджэячсмитьбюе"
LAYOUT = str.maketrans(EN, RU)
TRANSLIT = [("shch", "щ"), ("sch", "щ"), ("zh", "ж"), ("kh", "х"), ("ts", "ц"), ("ch", "ч"), ("sh", "ш"), ("yu", "ю"),
            ("ya", "я"), ("yo", "е"), ("ck", "к"), ("ph", "ф"), ("oo", "у"), ("ee", "и"), ("x", "кс"), ("w", "в")]
LETTERS = dict(zip("abcdefghijklmnopqrstuvyz", "абкдефгхийклмнопкрстувыз"))
LETTER = "0-9a-zа-я"


# Exact identity must never be stemmed: cola is not sausage, brands and preparation are constraints.
IDENTITY_GROUPS = (
    ("кола", "cola", "кока-кола", "coca-cola", "кока кола", "coca cola"),
    ("пепси", "pepsi"),
    ("heinz", "хайнц", "хейнц"),
    ("activia", "активиа", "активия"),
    ("alpro", "альпро", "алпро"),
    ("maxler", "макслер", "макселер"),
    ("bombbar", "бомббар", "бомбар"),
    ("zero", "зеро", "без сахара"),
    ("сухой", "сухая", "сухое", "сухие", "сухую", "сухого", "сухих"),
    ("вареный", "вареная", "вареное", "вареные", "вареную", "отварной", "отварная", "отварное", "отварные", "готовый", "готовая", "готовое", "готовые"),
    ("кус-кус", "кускус"),
    ("без добавленного сахара",),
    ("коллаген", "collagen"),
    ("креатин", "creatine"),
    ("черкашин", "черкашина", "черкашинские", "черкашинская", "черкашин и партнеръ", "черкашин и партнер", "cherkashin"),
    ("вкуспольза", "вкус & польза", "вкус&польза", "вкус и польза", "вкус польза", "вкус-польза"),
    ("пятерочка", "пятерочки", "5ка", "5ka", "pyaterochka"),
    ("пятерочка-кафе", "пятерочка кафе", "5ка кафе", "5ka кафе"),
    ("магнит", "магнита", "magnit"),
    ("snickers", "сникерс", "сникерз"),
    ("7days", "7 days", "7дейс", "7 дейс", "7дэйс", "7 дэйс"),
    ("twix", "твикс"),
    ("bounty", "баунти"),
    ("mirel", "мирель"),
    ("old town", "олд таун"),
    ("хот-дог", "хотдог", "хот дог", "hot dog"),
    ("френч-дог", "френчдог", "френч дог", "french dog"),
    ("макфа", "makfa"),
    ("barilla", "барилла", "барила"),
    ("агро-альянс", "агроальянс", "агро альянс", "agro-alliance"),
    ("мистраль", "mistral"),
    ("дымов", "dymov"),
    ("fitkit", "fit kit", "фит кит", "фиткит"),
    ("увелка", "uvelka"),
    ("proteinrex", "protein rex", "протеинрекс", "протеин рекс"),
    ("smartbar", "smart bar", "смартбар", "смарт бар"),
    ("bite", "take a bite", "байт", "тейк э байт"),
    ("chikalab", "chika lab", "чикалаб", "чика лаб"),
    ("snaq", "snaq fabriq", "снак фабрик", "снэк фабрик", "снакфабрик"),
)
IDENTITY = {word: group for group in IDENTITY_GROUPS for word in group}
EXACT = set(IDENTITY)
# Collapse recognized full brand phrases before tokenization, never globally
# rewrite words like "вкус": a flavor is not a request for a brand.
QUERY_ALIASES = sorted(
    ((alias, group[0]) for group in IDENTITY_GROUPS for alias in group
     if alias != group[0] and (" " in alias or "&" in alias or re.match(r"^\d+[a-zа-я]", alias))),
    key=lambda pair: -len(pair[0]),
)


def query_words(q: str) -> list[str]:
    q = re.sub(r"\bcottage\s+cheese\b", "творог", norm(q))
    q = re.sub(r"[‐‑–—]", "-", q)
    q = re.sub(r"\s*&\s*", " & ", q)
    for alias, canonical in QUERY_ALIASES:
        pattern = r"(^|[^a-zа-я0-9])" + re.escape(alias).replace(r"\ ", r"\s+") + r"(?=$|[^a-zа-я0-9])"
        q = re.sub(pattern, lambda match: match.group(1) + canonical, q)
    return re.findall(r"без добавленного сахара|без сахара|[a-zа-я]+(?:-[a-zа-я0-9]+)*|\d+(?:[.,]\d+)?%?", q)


def exact_variant(w: str) -> bool:
    return w in EXACT or bool(re.fullmatch(r"\d+(?:[.,]\d+)?%?", w))


def fuzzy_allowed(q: str) -> bool:
    words = query_words(q)
    return len(words) == 1 and len(words[0]) >= 4 and not exact_variant(words[0])


def norm(q: str) -> str:
    return q.lower().replace("ё", "е")


def stem(w: str) -> str:
    if exact_variant(w) or not re.fullmatch(r"[а-я]+", w):
        return w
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
    if re.fullmatch(r"\d+[.,]\d+%?", word):
        return list(dict.fromkeys([word, word.replace(",", "."), word.replace(".", ",")]))
    if word in IDENTITY:
        return list(dict.fromkeys([word, *IDENTITY[word]]))
    key = word if word in SYNONYMS or len(word) < 5 else max(SYNONYMS, key=lambda k: similar(word, k))
    if similar(word, key) < 0.85:
        key = word
    out = [word, key, *SYNONYMS.get(key, [])]  # a typo of an everyday word: "кртошка" -> "картошка" -> "картофель"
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


def word_start(column, stem_: str):
    """`column` has a word starting with `stem_` ("огур" matches "Огурцы", not "йогурт")."""
    return has_word(column, stem_) if exact_variant(stem_) else column.op("~")(rf"(^|[^{LETTER}])" + re.escape(stem_))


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


def fuzzy_match(words: list[str], text: str, cutoff: float = 0.80) -> float:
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
