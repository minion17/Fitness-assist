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
    "спагетти": ["макароны"], "паста": ["макароны"], "вермишель": ["макароны"], "лапша": ["макароны"],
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
    "protein": "протеин", "turkey": "индейка", "shrimp": "креветки", "pizza": "пицца", "burger": "бургер",
}

EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`"
RU = "йцукенгшщзхъфывапролджэячсмитьбюе"
LAYOUT = str.maketrans(EN, RU)
TRANSLIT = [("shch", "щ"), ("sch", "щ"), ("zh", "ж"), ("kh", "х"), ("ts", "ц"), ("ch", "ч"), ("sh", "ш"), ("yu", "ю"),
            ("ya", "я"), ("yo", "е"), ("ck", "к"), ("ph", "ф"), ("oo", "у"), ("ee", "и"), ("x", "кс"), ("w", "в")]
LETTERS = dict(zip("abcdefghijklmnopqrstuvyz", "абкдефгхийклмнопкрстувыз"))
LETTER = "0-9a-zа-я"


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
    key = word if word in SYNONYMS or len(word) < 5 else max(SYNONYMS, key=lambda k: similar(word, k))
    if similar(word, key) < 0.85:
        key = word
    out = [word, key, *SYNONYMS.get(key, [])]  # a typo of an everyday word: "кртошка" -> "картошка" -> "картофель"
    if re.fullmatch(r'\d+[.,]\d+%?',word):out += [word.replace(',','.'),word.replace('.',',')]
    if word in ENGLISH:
        return list(dict.fromkeys([word, ENGLISH[word], *SYNONYMS.get(ENGLISH[word], [])]))
    if re.fullmatch(r"[a-z\[\];',.`]+", word):
        out += [word.translate(LAYOUT), translit(word)]
    return list(dict.fromkeys(out))


def alternatives(q: str) -> list[list[str]]:
    """Per query word, the stems any of which must start a word of the product ("картошка" → картошк | картофел)."""
    return [list(dict.fromkeys(stem(v) for v in variants(w))) for w in query_words(q)]


def query_words(q):
    return re.findall(r"[a-z]+(?:[\[\];',`][a-z]+)+|[a-zа-я0-9]+(?:[.,]\d+)?%?",norm(q))


def fat_percentage(q):
    if not re.search(r'\b(?:молок|творог|кефир|сметан|сливк|сыр\b|йогурт)',norm(q)):return None
    if re.search(r'\d+(?:[.,]\d+)?\s*[-–]\s*\d+(?:[.,]\d+)?\s*%',norm(q)):return None
    explicit=list(re.finditer(r'(?<![\d.,])\d+(?:[.,]\d+)?\s*%',norm(q)))
    for m in explicit or re.finditer(r'(?<![\d.,])\d+(?:[.,]\d+)?\s*%?(?![\d.,])',norm(q)):
        if re.match(r'\s*(?:кг|гр|г|мл|л|шт|месяц[а-я]*|мес|лет|год[а-я]*)(?![а-я])',norm(q)[m.end():]):continue
        value=m[0].strip().rstrip('%').strip().replace(',','.')
        if float(value)<=100:return str(float(value)).removesuffix('.0')
    return None


def fat_pattern(value):
    whole,_,fraction=value.partition('.')
    number=re.escape(whole)+(r'[.,]'+re.escape(fraction)+r'0*' if fraction else r'(?:[.,]0+)?')
    return r'(^|[^0-9.,])'+number+r'\s*%'


def matching_query(q):
    words=query_words(re.sub(r'\b(?:сырой|сырая|сырое|сырые|сухой|сухая|сухое|сухие|готовый|готовая|готовое|готовые)\b',' ',norm(q)))
    if fat_percentage(q) is not None:words=[w for w in words if not re.fullmatch(r'\d+(?:[.,]\d+)?%?',w)]
    return ' '.join(words)


def candidate_allowed(q,name):
    query,text=norm(q),norm(name)
    fat=fat_percentage(q)
    if fat is not None and not re.search(fat_pattern(fat),text):return False
    main=re.split(r'\b(?:со? вкусом|с добавлением)\b',text)[0]
    cooked=bool(re.search(r'\b(?:готов|отвар|варен|жарен|запеч|тушен)|\bсу[ -]?вид',main))
    frozen=bool(re.search(r'заморож|морожен|\bзам\.',main))
    if re.search(r'\bготов(?:ый|ая|ое|ые)\b',query) and not cooked:return False
    if re.search(r'\bсыр(?:ой|ая|ое|ые)\b',query) and (cooked or re.search(r'копчен|вялен|солен|марин|консерв',main)):return False
    if re.search(r'\bсух(?:ой|ая|ое|ие)\b',query) and (cooked or frozen or re.search(r'гарнир|с овощ|с гриб',main)):return False
    return True


def first_words(q: str) -> list[str]:
    """The first query word with its synonyms, whole: ranks "Картофель" above "Пирожное картошка"."""
    return [v for w in norm(q).split()[:1] for v in variants(w)]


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
