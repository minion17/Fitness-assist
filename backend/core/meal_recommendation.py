"""Conservative, deterministic ranking for the diary's automatic meal ideas.

All food quantities and nutrient values come from the owner's diary or existing
catalog rows. This is not a recipe generator, allergy/trace guarantee or medical
prescription. An exact simple-food name is a deliberately narrow composition
classification; unknown/branded/composite foods are not inferred from a label.
"""
from dataclasses import dataclass
from functools import lru_cache
from math import isfinite
import re

from backend.core.meal_snapshot import _catalog, _recipe_contract

MACROS = ("kcal", "protein_g", "fat_g", "carbs_g")
SHARES = {"breakfast": .30, "lunch": .38, "dinner": .32, "snack": .15}
DIETS = {
    "omnivore": (),
    "pescatarian": ("meat", "animalCollagen", "gelatin"),
    "vegetarian": ("meat", "fish", "shellfish", "animalCollagen", "gelatin"),
    "vegan": ("meat", "fish", "shellfish", "dairy", "egg", "honey", "animalCollagen", "gelatin"),
}
NONE = {"", "нет", "нет аллергии", "нет аллергий", "нет ограничений", "ничего", "отсутствует", "отсутствуют"}
STOP = {"на", "и", "или", "не", "ем", "без", "аллергия", "аллергии", "продукты", "продуктов", "филе", "сушеное", "замороженная", "хлопья"}
PROFILE_TAGS = {"dairy": "dairy", "eggs": "egg", "egg": "egg", "gluten": "gluten", "nuts": "nuts", "fish": "fish"}

# Reviewed names are exact unbranded, shared simple-food entries already in
# content/products/*.json. Cooked and dry grains are deliberately different.
# These tags classify named ingredients, not ingredients/trace allergens on a
# manufacturer's actual package. Unknown combinations are never guessed.
PLAIN = {
    "Хлопья овсяные Геркулес": ("oats", "gluten"),
    "Овсянка на воде": ("oats", "gluten"),
    "Гречка варёная": ("buckwheat",),
    "Рис белый варёный": ("rice",),
    "Рис бурый варёный": ("rice",),
    "Яйцо варёное": ("egg",),
    "Яйцо куриное С0": ("egg",),
    "Хлеб пшеничный (ломтик)": ("bread", "wheat", "gluten", "labelCheck"),
    "Куриная грудка без кожи (варёная)": ("chicken", "poultry", "meat"),
    "Куриная грудка запечённая": ("chicken", "poultry", "meat"),
    "Минтай запечённый": ("fish",),
    "Картофель варёный": ("potato",),
    "Чечевица варёная": ("lentils", "legumes"),
    "Фасоль красная варёная": ("beans", "greenBeans", "legumes"),
    "Фасоль белая варёная": ("whiteBeans", "greenBeans", "legumes"),
    "Тофу": ("tofu", "soy", "legumes", "labelCheck"),
    "Капуста брокколи на пару": ("broccoli", "cabbage"),
    "Огурец": ("cucumber",),
    "Помидор": ("tomato",),
    "Яблоко": ("apple",),
    "Банан": ("banana",),
    "Творог 2%": ("curd", "dairy", "labelCheck"),
    "Греческий йогурт 0%": ("yogurt", "dairy", "labelCheck"),
    "Масло оливковое": ("oil",),
}

# Ingredients are only exact named catalog rows, portions in grams of the named
# form (dry oats ≠ cooked rice). No fabricated product, brand, or nutrient values.
# A standard plate uses a handful of ingredients; the diary cannot know current
# stock, a user's actual cooking time, or the live price of these products.
IDEAS = {
    "breakfast": [
        (("Хлопья овсяные Геркулес", 60), ("Банан", 120)),
        (("Яйцо варёное", 165), ("Хлеб пшеничный (ломтик)", 60), ("Огурец", 100)),
        (("Творог 2%", 200), ("Банан", 120)),
        (("Греческий йогурт 0%", 250), ("Яблоко", 180), ("Хлопья овсяные Геркулес", 40)),
        (("Гречка варёная", 230), ("Чечевица варёная", 150), ("Помидор", 100)),
        (("Рис белый варёный", 200), ("Тофу", 180), ("Огурец", 100)),
    ],
    "lunch": [
        (("Куриная грудка без кожи (варёная)", 150), ("Гречка варёная", 200), ("Огурец", 150)),
        (("Куриная грудка запечённая", 150), ("Рис белый варёный", 180), ("Помидор", 120)),
        (("Минтай запечённый", 180), ("Картофель варёный", 250), ("Капуста брокколи на пару", 150)),
        (("Чечевица варёная", 220), ("Гречка варёная", 220), ("Помидор", 150), ("Масло оливковое", 10)),
        (("Фасоль красная варёная", 200), ("Рис белый варёный", 180), ("Огурец", 150), ("Масло оливковое", 10)),
        (("Тофу", 220), ("Рис белый варёный", 180), ("Капуста брокколи на пару", 150), ("Масло оливковое", 10)),
        (("Фасоль белая варёная", 200), ("Картофель варёный", 250), ("Помидор", 150), ("Масло оливковое", 10)),
    ],
    "dinner": [
        (("Куриная грудка запечённая", 150), ("Гречка варёная", 180), ("Огурец", 150)),
        (("Минтай запечённый", 180), ("Картофель варёный", 220), ("Капуста брокколи на пару", 150)),
        (("Творог 2%", 200), ("Банан", 120)),
        (("Чечевица варёная", 200), ("Гречка варёная", 170), ("Помидор", 150), ("Масло оливковое", 10)),
        (("Фасоль красная варёная", 180), ("Картофель варёный", 240), ("Огурец", 150), ("Масло оливковое", 10)),
        (("Тофу", 200), ("Рис белый варёный", 160), ("Капуста брокколи на пару", 150), ("Масло оливковое", 10)),
    ],
    "snack": [
        (("Греческий йогурт 0%", 200), ("Яблоко", 120)),
        (("Творог 2%", 170),),
        (("Яйцо варёное", 110), ("Огурец", 100)),
        (("Банан", 120),),
        (("Яблоко", 180), ("Банан", 100)),
        (("Фасоль белая варёная", 150), ("Помидор", 100)),
    ],
}


def normalized(value: str) -> str:
    return " ".join(value.casefold().replace("ё", "е").split())


@lru_cache(maxsize=1)
def _terms():
    core = _catalog()
    identifiers = {}
    for pid, (name, tags) in core["names"].items():
        identifiers.setdefault(normalized(pid), set()).add(pid)
        identifiers.setdefault(normalized(name), set()).add(pid)
        for tag in tags:
            identifiers.setdefault(normalized(tag), set()).add(tag)
    return core["restrictions"]["terms"], core["restrictions"]["absent"], identifiers


def parse_text(value: str) -> tuple[set[str], set[str], set[str]]:
    """Tags + catalog-absent foods + unrecognized terms. Absence in the recipe
    book never implies absence from the user's other products."""
    tags, absent, unknown = set(), set(), set()
    value = normalized(value or "")
    if value in NONE:
        return tags, absent, unknown
    terms, absent_pattern, identifiers = _terms()
    for word in re.split(r"[\s,;.():/!—-]+", value):
        if not word or word in STOP:
            continue
        found = {tag for tag, pattern in terms.items() if re.fullmatch(pattern, word)}
        found.update(identifiers.get(word, ()))
        if found:
            tags.update(found)
        elif re.fullmatch(absent_pattern, word):
            absent.add(word)
        else:
            unknown.add(word)
    return tags, absent, unknown


@dataclass(frozen=True)
class Constraints:
    excluded: frozenset[str] = frozenset()
    preferred: frozenset[str] = frozenset()
    denied_recipe_names: frozenset[str] = frozenset()
    liked_recipe_names: frozenset[str] = frozenset()
    absent: frozenset[str] = frozenset()
    unresolved: frozenset[str] = frozenset()
    allergy: bool = False

    @property
    def restricted(self):
        return bool(self.excluded or self.absent or self.unresolved or self.allergy or self.denied_recipe_names)


def constraints(*, allergies="", profile_allergies=(), disliked="", liked="", dietary="omnivore",
                liked_recipe_ids=(), disliked_recipe_ids=()) -> Constraints:
    allergy_tags, absent_a, unknown_a = parse_text(allergies)
    preference_tags, absent_d, unknown_d = parse_text(disliked)
    pref, _, _ = parse_text(liked)
    profile_tags = {PROFILE_TAGS[a] for a in profile_allergies if a in PROFILE_TAGS}
    missing_profile = set(profile_allergies) - PROFILE_TAGS.keys()
    allergy = bool(allergy_tags or absent_a or unknown_a or profile_allergies)
    # Unsupported diet or restriction means no automatic recommendation, not a guessed fallback.
    unknown = unknown_a | unknown_d | missing_profile
    if dietary not in DIETS:
        unknown.add("тип питания")
    recipes = _recipe_contract()["recipes"]
    recipe_names = lambda ids: frozenset(normalized(recipes[r]["name"]) for r in ids if r in recipes)
    return Constraints(
        frozenset(allergy_tags | preference_tags | profile_tags | set(DIETS.get(dietary, ())) | ({"labelCheck"} if allergy else set())),
        frozenset(pref), recipe_names(disliked_recipe_ids), recipe_names(liked_recipe_ids),
        frozenset(absent_a | absent_d), frozenset(unknown), allergy,
    )


@lru_cache(maxsize=1)
def plain_tags():
    return {normalized(name): frozenset(tags) for name, tags in PLAIN.items()}


def product_tags(product) -> frozenset[str] | None:
    # Restriction-safe matching is intentionally exact and limited to shared,
    # non-branded generic product forms with known simple ingredient classes.
    if product.owner_user_id is not None or product.brand or product.unverified:
        return None
    return plain_tags().get(normalized(product.name))


def valid_product(product) -> bool:
    vals = [getattr(product, field) for field in MACROS]
    try:
        valid = all(type(v) in (int, float) and isfinite(v) and v >= 0 for v in vals)
    except (ValueError, OverflowError):
        valid = False
    return bool(valid and not product.unverified and vals[0] <= 1000 and sum(vals[1:]) <= 105)


def allows(product, policy: Constraints) -> bool:
    if not valid_product(product) or policy.unresolved:
        return False
    name = normalized(product.name)
    if name in policy.denied_recipe_names or any(word in name.split() for word in policy.absent):
        return False
    # Only a simple-food tag match can establish enough ingredient information.
    tags = product_tags(product)
    if policy.excluded or policy.absent or policy.allergy:
        return tags is not None and not (tags & policy.excluded)
    return True


def meal_aim(targets: dict, eaten: dict, meal: str, selected=()) -> tuple[float, dict]:
    left = {key: max(0., targets[key] - eaten[key]) for key in MACROS}
    if meal == "dinner":
        aim = min(left["kcal"], targets["kcal"] * .50)
    else:
        # Selected meals are a user's planner preference, not a declaration that
        # a meal was already eaten. If this is an unselected meal, keep generic share.
        slots = tuple(dict.fromkeys(s for s in selected if s in SHARES))
        share = SHARES[meal]
        if meal in slots and len(slots) >= 2 and "dinner" in slots:
            share /= sum(SHARES[s] for s in slots)
        aim = min(left["kcal"], targets["kcal"] * min(.65, share * 1.2))
    ratio = min(1., aim / max(targets["kcal"], 1.))
    relevant = {
        key: left[key] if meal == "dinner" and aim == left["kcal"] else min(left[key], targets[key] * ratio)
        for key in MACROS[1:]
    }
    return aim, relevant


def rank(candidates: list[dict], target: dict, eaten: dict, meal: str, *, selected=(), limit=3) -> list[dict]:
    """Nutrient fit first, explicit preferences and genuine same-slot familiarity
    as bounded tie-breakers. No new foods if nothing fits the recorded remainder.
    Excess macros are a soft signal, never a rigid prohibition on eating."""
    aim, wanted = meal_aim(target, eaten, meal, selected)
    remaining = target["kcal"] - eaten["kcal"]
    if remaining < 150 or aim <= 0:
        return []
    def food_score(c):
        kcal_gap = abs(aim - c["kcal"]) / max(aim, 1.)
        loss = kcal_gap
        for key, weight in (("protein_g", .85), ("fat_g", .36), ("carbs_g", .30)):
            delta = wanted[key] - c[key]
            if delta >= 0:
                loss += weight * delta / max(wanted[key], target[key] * .18, 1.)
            else:
                # Surplus against the day, not the arbitrary slot allocation.
                excess = max(0., eaten[key] + c[key] - target[key])
                loss += weight * .55 * excess / max(target[key], 1.)
        return loss - min(.23, c.get("preference", 0.)) - min(.44, c.get("familiarity", 0.))
    eligible = [c for c in candidates if c["items"] and 0.35 * aim <= c["kcal"] <= min(remaining, aim * 1.10)]
    # Choose best portion of similar combinations; fresh/current nutrition for
    # future logging, snapshot nutrition only when reading what was already eaten.
    out, seen, titles = [], set(), set()
    for c in sorted(eligible, key=lambda c: (food_score(c), c.get("source")=="idea", c["title"])):
        key = frozenset(item["product_id"] for item in c["items"])
        if key in seen or c["title"] in titles:
            continue
        seen.add(key)
        titles.add(c["title"])
        out.append(c)
        if len(out) == limit:
            break
    return out


def preference_bonus(pairs, policy: Constraints) -> float:
    return min(.23, sum(.08 for p, _ in pairs if (product_tags(p) or frozenset()) & policy.preferred or normalized(p.name) in policy.liked_recipe_names))
