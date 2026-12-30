"""What a user can do right in the chat, without opening the app: log food by text or photo, water, weight,
"Сегодня", today's workout, the product tour. The diary, targets and XP are the same as in the Mini App."""
import asyncio
import base64
import html
import json
import logging
import re
import time
from datetime import timedelta
from pathlib import Path

from aiogram import Bot, F, Router
from aiogram.filters import Command, CommandObject
from aiogram.types import (
    BufferedInputFile, CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, InputMediaPhoto, KeyboardButton,
    Message, ReplyKeyboardMarkup, WebAppInfo,
)
from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import selectinload

from backend.database.food_history import nutrient_col
from backend.api.ai import DraftItem, recognise, save_draft
from backend.api.daily import GLASS_ML, WaterIn, add_water, local_start
from backend.api.deps import get_or_create_user
from backend.api.quests import plural
from backend.api.stats import today_targets
from backend.bot import cards, daycard, effects, faq, nex, posters, stickers, tidy
from backend.core import alerts, clock, speech
from backend.core.config import Settings
from backend.core.search import norm, stem
from backend.database.db import SessionLocal
from backend.database.models import (
    BodyMeasurement, FoodLog, Product, Profile, Program, ProgramDay, ProgramExercise, User, WorkoutLog,
)
from backend.database import economy as economy_v2
from backend.database.rewards import award_xp, settle_meal_xp

router = Router()
router.message.filter(F.chat.type == "private")
owner = Router()  # the owner's own actions; included before `router`, which takes any photo or text as food
owner.message.filter(F.chat.type == "private")
log = logging.getLogger("bot.chat")

MEALS = {"breakfast": "завтрак", "lunch": "обед", "dinner": "ужин", "snack": "перекус"}
CODE = {"b": "breakfast", "l": "lunch", "d": "dinner", "s": "snack"}  # short forms: callback data is limited to 64 bytes
SHORT = {v: k for k, v in CODE.items()}
DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]

BTN_FOOD, BTN_WATER, BTN_TODAY, BTN_WORKOUT, BTN_HABITS, BTN_SLEEP, BTN_SUPPS = (
    "🥘 Еда", "💧 +250 мл", "📊 Сегодня", "💪🏻 Тренировка", "✅ Привычки", "😴 Сон", "💊 БАДы")
KEYBOARD = ReplyKeyboardMarkup(
    keyboard=[[KeyboardButton(text=BTN_FOOD), KeyboardButton(text=BTN_WATER), KeyboardButton(text=BTN_SUPPS)],  # sleep, once a day, is under «Сегодня»
              [KeyboardButton(text=BTN_TODAY), KeyboardButton(text=BTN_WORKOUT), KeyboardButton(text=BTN_HABITS)]],
    resize_keyboard=True, is_persistent=True, input_field_placeholder="Например: гречка 150 г, курица 120 г",
)
EXAMPLE = "«овсянка 60 г, банан» или «гречка 150 г и котлета»"


def labels(button: str) -> set[str]:
    """A reply-keyboard label as any keyboard sent it: with today's emoji, an older one («🍽 Еда», «💪 Тренировка») or none."""
    plain = button.split(" ", 1)[1]
    return {button, plain, *(f"{e} {plain}" for e in ("🍽", "🥘", "💪", "💪🏻", "💧", "📊"))}


HELP = (
    f"🍽 Еду записывай прямо здесь: напиши, например {EXAMPLE}, скажи голосом 🎙 или пришли фото тарелки 📸. Посчитаю и запишу.\n\n"
    "Вода: «500 мл». Вес: «вес 76,4». Поправить: «убери хлеб» или «риса было 200».\n\n"
    "Привычки: кнопка «Привычки» или словами: «отметь витамины», «новая привычка читать 10 минут».\n\n"
    "Сон: «спал 7 часов» или «лёг в 23:30, встал в 7:10». БАДы: «бады: магний 400 мг вечером», потом «принял магний».\n\n"
    "Днём и вечером пришлю список того, что ещё не сделано. Всё сделано — молчу.\n\n"
    "Если что-то непонятно про еду или тренировки, просто спроси меня, например «чем заменить гречку?».\n\n"
    "Как идут дела: /progress — неделя и месяц, /streak — серия дней, /workout — тренировка и какие мышцы она нагружает.\n\n"
    "Можно позвать тренера к дневнику, отправить список покупок в семейный чат и соревноваться с друзьями. "
    "Команды в меню слева от поля ввода, остальное в приложении (кнопка «Nextly»)."
)


def app_url(query: str = "") -> str:
    url = Settings().webapp_url  # re-read: the tunnel script rewrites it when the tunnel reconnects
    return f"{url}{'&' if '?' in url else '?'}{query}" if query else url


def app_button(text: str, query: str = "") -> InlineKeyboardButton | None:
    """The main action of a message: into the app. Blue, with Nex's visor as its icon (icons.Polish turns 📱 into it)."""
    url = app_url(query)
    return InlineKeyboardButton(text=f"📱 {text}", web_app=WebAppInfo(url=url), style="primary") if url.startswith("https://") else None


def kb(*rows: list[InlineKeyboardButton | None]) -> InlineKeyboardMarkup | None:
    rows = [[b for b in r if b] for r in rows]
    rows = [r for r in rows if r]
    return InlineKeyboardMarkup(inline_keyboard=rows) if rows else None


async def edit(call: CallbackQuery, text: str | None, markup: InlineKeyboardMarkup | None) -> None:
    """Change the message under a button: its text, or the caption when it is a picture; text=None keeps the words."""
    m = call.message
    try:
        if text is None:
            await m.edit_reply_markup(reply_markup=markup)
        elif m.photo:
            await m.edit_caption(caption=text, reply_markup=markup)
        else:
            await m.edit_text(text, reply_markup=markup)
    except Exception:
        log.debug("message not edited", exc_info=True)  # the same state (a double tap) or too old to edit; what was tapped is saved


def n(x: float) -> str:
    return f"{round(x):,}".replace(",", " ")


def dec(x: float) -> str:
    return f"{x:.1f}".rstrip("0").rstrip(".").replace(".", ",")


def liters(ml: float) -> str:
    return f"{ml / 1000:.2f}".rstrip("0").rstrip(".").replace(".", ",")


def guess_meal(hour: int) -> str:
    if 5 <= hour < 11:
        return "breakfast"
    if 11 <= hour < 16:
        return "lunch"
    if 18 <= hour < 23:
        return "dinner"
    return "snack"


def pack(ids: list[int]) -> str:
    return ".".join(_b36(i) for i in ids)


def unpack(s: str) -> list[int]:
    return [int(x, 36) for x in s.split(".") if x]


def _b36(i: int) -> str:
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = ""
    while True:
        i, r = divmod(i, 36)
        out = digits[r] + out
        if not i:
            return out


# A meal the next text message goes to ("Записать ужин" in the evening): chat id -> (meal, until).
# shortcut: in memory, lost on restart; then the meal is guessed by the time, which is the usual case anyway
_asked: dict[int, tuple[str, float]] = {}


def asked_meal(chat_id: int) -> str | None:
    meal, until = _asked.pop(chat_id, (None, 0))
    return meal if until > time.time() else None


def tgd(tg_user) -> dict:
    """The shape the API's handlers get from initData."""
    return {"id": tg_user.id, "first_name": tg_user.first_name, "username": tg_user.username, "language_code": tg_user.language_code}


async def me(session, tg_user) -> tuple[User, Profile | None]:
    """The user's account (created on first contact) with their timezone applied to clock.today()."""
    user = await get_or_create_user(tgd(tg_user), session)
    return user, await session.get(Profile, user.id)


async def need_profile(message: Message) -> None:
    await message.answer("Сначала короткая анкета — 2 минуты. Без неё я не знаю твою норму калорий.",
                         reply_markup=kb([app_button("Заполнить анкету")]))


# ---- Food ----

SPLIT = re.compile(r"\s*(?:,(?=\s)|(?<!\d),|,(?!\d)|;|\n|\s+и\s+|\s+с\s+|\s+со\s+)\s*", re.I)  # not the comma in "0,5 л"
AMOUNT = re.compile(r"(\d+(?:[.,]\d+)?)\s*(кг|килограмм\w*|г|гр|грамм\w*|g|мл|ml|л|литр\w*)(?![а-яa-z])\.?", re.I)
COUNT = re.compile(r"(?:^|\s)(\d+(?:[.,]\d+)?)\s*(?:шт\w*\.?)?(?:\s|$)", re.I)

PLAIN_SPLIT = re.compile(SPLIT.pattern.replace(r"|\s+с\s+|\s+со\s+", ""), re.I)  # keeps «кофе с молоком» in one piece
LEAD = re.compile(r"^(?:(?:я|мы|ещ[её]|сегодня|сейчас|потом|утром|дн[её]м|вечером|на\s+(?:завтрак|обед|ужин|перекус)|(?:съ|по)?ел[аи]?|(?:вы)?пил[аи]?|был[аои]?)\b[\s:—-]*)+", re.I)
NUMBERS = {"пол": .5, "половина": .5, "половину": .5, "полтора": 1.5, "полторы": 1.5, "один": 1, "одна": 1, "одно": 1, "одну": 1, "пара": 2, "пару": 2,
           "два": 2, "две": 2, "двух": 2, "три": 3, "трех": 3, "четыре": 4, "четырех": 4, "пять": 5, "пяти": 5, "шесть": 6}
NUMBER = re.compile(rf"\b({'|'.join(sorted(NUMBERS, key=len, reverse=True))})\b", re.I)
EGGS = re.compile(r"\s+из\s+(\d+)\s*(?:-?х\s+)?яиц\w*", re.I)  # «омлет из 2 яиц»
EGG_DISH_G = 60  # an egg with its share of milk
# «чашка кофе», «кусок хлеба»: amount and unit; None = pieces or usual portions of that food
MEASURES = {"тарелк": None, "порци": None, "миск": None, "кусо": None, "куск": None, "ломт": None, "чашк": (200, "ml"), "чашеч": (200, "ml"), "кружк": (300, "ml"),
            "стакан": (200, "ml"), "бокал": (150, "ml"), "бутыл": (500, "ml"), "столов": (15, "g"), "чайн": (5, "g"), "ложк": (15, "g"), "горст": (30, "g")}
MEASURE = re.compile(rf"(?:^|\s)({'|'.join(MEASURES)})[а-яё]*(?:\s+лож[а-яё]+)?(?=\s)", re.I)
# shortcut: usual portions in grams by the start of the dish's name, for a phrase without grams and no AI to estimate it
USUAL = {"кофе": 200, "капуч": 250, "латте": 300, "американо": 200, "эспресс": 40, "какао": 250, "чай": 250, "сок": 200, "морс": 200, "компот": 200, "молок": 200,
         "кефир": 250, "ряженк": 250, "смузи": 300, "кола": 330, "пиво": 500, "вино": 150, "омлет": 120, "яичниц": 110, "глазунь": 110, "каш": 250, "овсян": 250, "гречк": 200,
         "рис": 200, "макарон": 200, "паст": 200, "пюре": 200, "картоф": 200, "картош": 200, "плов": 250, "булгур": 200, "суп": 300, "борщ": 300, "щи": 300, "солянк": 300, "окрошк": 300,
         "салат": 200, "винегрет": 200, "оливье": 200, "пельмен": 250, "вареник": 250, "пицц": 150, "шаурм": 350, "бургер": 250, "куриц": 150, "курин": 150, "индейк": 150,
         "говядин": 150, "свинин": 150, "рыб": 150, "лосос": 150, "творог": 180, "йогурт": 150, "сырник": 150, "сырок": 45, "сыр": 30, "колбас": 40, "ветчин": 40, "хлеб": 30, "сливоч": 10, "масло": 10, "сметан": 20,
         "медов": 100, "мед": 15, "варень": 20, "сахар": 5, "шоколад": 25, "печенье": 30, "печень": 150, "орех": 30, "миндал": 30, "мороженое": 80, "торт": 100}
FORMS = {"чая": "чай", "чаю": "чай", "яиц": "яйцо", "масло": "сливочное масло", "маслом": "сливочное масло", "масла": "сливочное масло"}  # too short or irregular for the search's stems
COOKED = re.compile(r"рис|гречк|греч|макарон|паст|спагетти|булгур|кускус|перлов|пшен|овсян|каш|киноа|чечевиц")  # eaten boiled, weighed boiled


def dry(name: str, p: dict) -> bool:
    """The catalog's dry groats for someone who ate the boiled dish: 3 times the calories."""
    return bool(COOKED.match(norm(name))) and p["kcal"] > 250 and "сух" not in norm(name)


def same_dish(a: str, b: str) -> bool:
    return [stem(w) for w in norm(a).split()] == [stem(w) for w in norm(b).split()]


def usual_grams(name: str) -> float | None:
    return next((g for k, g in USUAL.items() if norm(name).startswith(k)), None)


def split_food(text: str, keep: tuple[str, ...] = ()) -> list[tuple[str, float | None, str | None, float | None]]:
    """"гречка 150 г, 2 яйца" -> [(name, amount, unit, count)]: unit "g" or "ml", count = pieces.
    `keep`: dishes whose own «с» doesn't split them («кофе с молоком»)."""
    out = []
    for part in (q for p in PLAIN_SPLIT.split(text.strip()) for q in ([p] if any(k in norm(p) for k in keep) else SPLIT.split(p))):
        part = LEAD.sub("", part)
        part = NUMBER.sub(lambda x: f"{NUMBERS[x[1].lower()]:g}", part.replace("ё", "е"))
        amount = unit = count = None
        if eggs := EGGS.search(part):
            part = f"{part[:eggs.start()]}{part[eggs.end():]} {EGG_DISH_G * int(eggs[1])} г"
        m = AMOUNT.search(part)
        if not m and (cup := MEASURE.search(part)):
            size = MEASURES[next(k for k in MEASURES if cup[1].lower().startswith(k))]
            part = part[:cup.start()] + " " + part[cup.end():]
            if size:
                c = COUNT.search(part)
                part = COUNT.sub(" ", part, count=1) + f" {size[0] * (float(c[1].replace(',', '.')) if c else 1):g} {'мл' if size[1] == 'ml' else 'г'}"
                m = AMOUNT.search(part)
        if m:
            amount = float(m[1].replace(",", "."))
            u = m[2].lower()
            if u in ("мл", "ml"):
                unit = "ml"
            elif u.startswith("л"):
                unit, amount = "ml", amount * 1000
            elif u.startswith("к"):
                unit, amount = "g", amount * 1000
            else:
                unit = "g"
            part = part[:m.start()] + " " + part[m.end():]
        else:
            c = COUNT.search(part)
            if c:
                count = float(c[1].replace(",", "."))
                if count >= 20:  # «курица 900»: nobody eats 900 pieces, it's grams
                    amount, unit, count = count, "g", None
                part = part[:c.start()] + " " + part[c.end():]
        name = re.sub(r"[^\w\s%-]", " ", part).strip()
        name = re.sub(r"\s+", " ", name)
        name = FORMS.get(name.lower(), name)
        if len(name) >= 2:
            out.append((name, amount, unit, count))
        elif amount is not None and out and out[-1][1] is None and out[-1][3] is None:
            out[-1] = (out[-1][0], amount, unit, None)  # «Овсянка, 60 грамм»: speech recognition puts a comma before the amount
    return out


async def find_local(session, tg: dict, text: str) -> tuple[list[DraftItem] | None, bool, bool]:
    """The catalog alone (no AI, free and instant) when every part is a known product with an amount we can work out.
    `sure`: every pick is the product's exact name or one this user has eaten before; otherwise the AI picks better
    ("рис" is boiled rice, not the first rice in the catalog), and these picks are only the fallback.
    `guessed`: some portion is a usual one, not the user's number."""
    from backend.api.main import search_products

    dishes = []  # «омлет с сыром» is one dish of the catalog, «гречка с котлетой» are two
    for name, *_ in split_food(text, keep=("",)):
        if re.search(r"\s(?:с|со)\s", name) and any(same_dish(p["name"], name) for p in await search_products(
                q=name[:100], quiet=True, tg=tg, session=session)):
            dishes.append(norm(name))
    parts = split_food(text, keep=tuple(dishes))
    if not parts or len(parts) > 12:
        return None, False, False
    user = await get_or_create_user(tg, session)
    eaten = set(await session.scalars(select(FoodLog.product_id).where(FoodLog.user_id == user.id).distinct()))
    items, sure, guessed = [], True, False
    for name, amount, unit, count in parts:
        found = await search_products(q=name[:100], quiet=True, tg=tg, session=session)  # their own products and history first
        mine = [p for p in found if p.get("id")]
        first = stem(norm(name).split()[0])[:4]
        named = [p for p in mine if any(w.startswith(first) for w in norm(p["name"]).split())]
        # «масло» is butter before «Тосты с маслом», «рис» is boiled rice before «Рис с овощами»; otherwise the search's order
        p = min((p for p in named if not dry(name, p)), default=None, key=lambda p: (
            not norm(p["name"]).startswith(first), bool(COOKED.match(norm(name))) and "варен" not in norm(p["name"]), " с " in p["name"] and " с " not in name))
        if p is None:
            return None, False, False
        sure = sure and (p["id"] in eaten or norm(p["name"]) == norm(name))
        usual = usual_grams(name)
        if amount is not None:
            grams = amount * (p["ml_g"] or 1) if unit == "ml" else amount
        elif count is None and usual and p["piece_g"] and p["piece_g"] * 2 <= usual:
            grams, sure, guessed = usual, False, True  # «пельмени» is a plate of them, not one
        elif p["piece_g"]:
            grams = p["piece_g"] * (count or 1)
        elif p["portion_g"]:
            grams = p["portion_g"] * (count or 1)
        elif usual:
            grams, sure, guessed = usual * (count or 1), False, True  # "сыр" without grams: the AI estimates better, this is for when it can't
        else:
            return None, False, False
        items.append(DraftItem(product_id=p["id"], name=p["name"][:200], grams=round(min(3000, max(1, grams)), 1),
                               kcal_100g=p["kcal"], protein_100g=p["protein_g"], fat_100g=p["fat_g"], carbs_100g=p["carbs_g"]))
    return items, sure, guessed


def draft_items(draft: dict) -> list[DraftItem]:
    return [DraftItem(**{k: it[k] for k in DraftItem.model_fields}) for it in draft["items"]]


async def day_kcal(session, user: User) -> float:
    rows = await session.execute(select(FoodLog.amount_g, nutrient_col("kcal")).join(Product, Product.id == FoodLog.product_id)
                                 .where(FoodLog.user_id == user.id, FoodLog.logged_at >= local_start(clock.today())))
    return sum(a * k / 100 for a, k in rows.all())


MEAL_ICON = {"breakfast": "🍳", "lunch": "🥗", "dinner": "🍝", "snack": "🍎"}
Row = tuple[str, float, float, float, float, float]  # name, grams, kcal / protein / fat / carbs per 100 g


def logged_text(meal: str, rows: list[Row], eaten: float, goal: dict | None, note: str = "") -> str:
    tot = [sum(r[i] * r[1] / 100 for r in rows) for i in (2, 3, 4, 5)]
    lines = [f"<b>{MEALS[meal].capitalize()} · {n(tot[0])} ккал</b>  записал ✓\n"]
    items = [f"{html.escape(name)} · {dec(g)} г — <b>{n(k * g / 100)} ккал</b>" for name, g, k, *_ in rows]
    # a long list folds into a quote that opens on tap: the total and the day bar stay in sight
    lines += [f"<blockquote expandable>{chr(10).join(items)}</blockquote>"] if len(items) > 2 else items
    lines.append(f"<i>Б {n(tot[1])} · Ж {n(tot[2])} · У {n(tot[3])} г</i>")
    if goal:
        norm, left = goal["calories"], goal["calories"] - eaten
        rest = f"осталось {n(left)}" if left > 0 else f"норма набрана{f', +{n(-left)} сверх' if left < -50 else ''}"
        lines.append(f"\nЗа день <b>{n(eaten)}</b> из {n(norm)} ккал · {rest}")
    if note:
        lines.append(f"\nⓘ {html.escape(note)}")
    return "\n".join(lines)


def has_more(markup) -> bool:
    """The card's «Что добрать» row is there: it stays when the card is redrawn for another meal."""
    return bool(markup) and any(b.callback_data == "eat" for row in markup.inline_keyboard for b in row)


async def worth_topping_up(session, user: User, profile: Profile | None, eaten: float) -> bool:
    """Afternoon or later, and a real part of the norm still to eat: the card offers ideas for it."""
    goal = await today_targets(session, user, profile) if profile else None
    return bool(goal) and clock.now().hour >= 15 and goal["calories"] - eaten >= 200


def logged_keyboard(meal: str, ids: list[int], open: bool = False, more: bool = False) -> InlineKeyboardMarkup | None:
    """One quiet row under the card: «Перекус ▾» (tap: the four meals as a 2×2 switch) and «Отменить»; later in the day
    a row «Что добрать» with ideas for what is left."""
    packed = pack(ids)
    if len(f"fm:x:{packed}") > 64:
        return kb([app_button("Открыть дневник", "open=food")])
    top_up = [InlineKeyboardButton(text="🍽 Что добрать", callback_data="eat")] if more else []
    if not open:
        return kb([InlineKeyboardButton(text=f"{MEAL_ICON[meal]} {MEALS[meal].capitalize()} ▾", callback_data=f"fp:{SHORT[meal]}:{packed}"),
                   InlineKeyboardButton(text="↩ Отменить", callback_data=f"fu:{packed}")], top_up)
    chips = [InlineKeyboardButton(text=f"✓ {MEALS[m].capitalize()}", callback_data="fm:same", style="success") if m == meal else
             InlineKeyboardButton(text=f"{MEAL_ICON[m]} {MEALS[m].capitalize()}", callback_data=f"fm:{SHORT[m]}:{packed}")
             for m in MEALS]
    return kb(chips[:2], chips[2:], [InlineKeyboardButton(text="↩ Отменить запись", callback_data=f"fu:{packed}")], top_up)


# The meal card a chat is filling: products sent one after another join it (one card, one total) instead of a card
# each. chat id -> (message id, meal, log ids, open until).
# shortcut: in memory, a restart starts a new card; that's all it costs
_cards: dict[int, tuple[int, str, list[int], float]] = {}
CARD_WINDOW = 20 * 60


def open_card(chat_id: int) -> tuple[int, str, list[int], float] | None:
    card = _cards.get(chat_id)
    return card if card and card[3] > time.time() else None


async def card_text(session, user: User, profile: Profile | None, meal: str, ids: list[int], note: str = "") -> tuple[str, list[int]]:
    """The card for these entries as they are in the diary now (moved or deleted elsewhere is taken into account)."""
    logs = list(await session.scalars(select(FoodLog).options(selectinload(FoodLog.product))
                                      .where(FoodLog.id.in_(ids or [0]), FoodLog.user_id == user.id).order_by(FoodLog.id)))
    from backend.database.food_history import snapshot_of
    rows = [(snap["name"], l.amount_g, snap["kcal"], snap["protein_g"], snap["fat_g"], snap["carbs_g"])
            for l in logs for snap in [snapshot_of(l, l.product)]]
    return logged_text(meal, rows, await day_kcal(session, user), await today_targets(session, user, profile), note), [l.id for l in logs]


async def log_food(message: Message, text: str = "", image: dict | None = None, heard: bool = False) -> None:
    async with SessionLocal() as session:
        user, profile = await me(session, message.from_user)
        if profile is None:
            await need_profile(message)
            return
        card = open_card(message.chat.id)
        asked = asked_meal(message.chat.id)
        meal = asked or (card[1] if card else guess_meal(clock.now().hour))
        if card and card[1] != meal:
            card = None  # "Записать ужин" while a lunch card is open: a new card
        items, sure, guessed = (None, False, False) if image else await find_local(session, tgd(message.from_user), text)
        note = ""
        if not sure and (image or items is None or Settings().anthropic_api_key):
            content = [image, {"type": "text", "text": "Что на фото и сколько примерно грамм?" + (f" Подпись: {text}" if text else "")}] \
                if image else [{"type": "text", "text": f"Пользователь пишет: {text}"}]
            try:
                started = time.perf_counter()
                async with effects.typing(message.bot, message.chat.id):  # «Некс печатает…» instead of a «Считаю…» message
                    draft = await recognise(session, user, "meal_photo" if image else "meal_text", content, text)
                log.info("took ai %s %.0f ms", "photo" if image else "text", (time.perf_counter() - started) * 1000)
            except HTTPException as e:
                if not items:
                    why = f": {e.detail}" if e.status_code != 503 else ""  # 503 is our setup (no AI key), not the user's business
                    await message.answer(f"Не получилось распознать{why}.\n\nНапиши с граммами, например {EXAMPLE} — "
                                         "такое я посчитаю и без AI.")
                    return
                draft = None  # AI unavailable or out of quota: the catalog's picks are still a good answer
            if draft is not None:
                items, note, guessed = draft_items(draft), draft["note"], False
        if guessed:
            note = "Граммы взял по обычной порции. Не так? Напиши, например «кофе было 300»"
        if not items and not heard:  # a voice message says below what it was heard as
            await message.answer(f"Не получилось определить продукты с корректным КБЖУ. {note or f'Напиши с граммами, например {EXAMPLE}.'}")
            return
        if heard:  # a voice message: what it was heard as, so a mishearing is seen at once and not taken for a wrong product
            note = f"Услышал: «{text}»" + (f". {note}" if note else "")
            if not items:
                await message.answer((html.escape(note) + "\n\n" if note else "") +
                                     f"Не понял, что записать. Напиши, например, {EXAMPLE}.", parse_mode="HTML")
                return
        before = await day_kcal(session, user)
        logs = await save_draft(session, user, meal, items)
        ids = [l.id for l in logs]
        if card:
            if meal == "snack":  # one snack group in the diary, not one per message
                first = await session.get(FoodLog, card[2][0]) if card[2] else None
                if first and first.user_id == user.id:
                    for l in logs:
                        l.snack_slot = first.snack_slot
                    await session.commit()
            ids = card[2] + ids
        await settle_meal_xp(session, user.id, clock.today(), meal)
        await show_card(message, session, user, profile, meal, ids, note, card)
        norm = (await today_targets(session, user, profile))["calories"]
        hit = before < norm * 0.9 <= await day_kcal(session, user) <= norm * 1.1  # this entry brought the day into the norm
    await effects.react(message, "👍")
    if hit:
        from backend.bot.main import first_time
        if await first_time(user.id, f"{clock.today()}:food_norm"):  # once a day, even if they undo and log again
            await stickers.send(message.bot, message.chat.id, "celebrate", effect="party")
    await daycard.refresh(message.bot, message.chat.id, create=True)
    if not image:  # the card shows what was understood; a photo of a plate is the user's to keep
        await tidy.later(message.chat.id, message.message_id, tidy.SOON)


async def show_card(message: Message, session, user: User, profile: Profile | None, meal: str, ids: list[int], note: str = "",
                    old: tuple | None = None) -> None:
    """The meal card at the bottom of the chat (the previous one of this meal removed), open for products sent next."""
    text, ids = await card_text(session, user, profile, meal, ids, note)
    if old:
        try:
            await message.bot.delete_message(message.chat.id, old[0])  # the card moves down to the newest message
        except Exception:
            pass
    if not ids:
        _cards.pop(message.chat.id, None)
        await message.answer("Карточка пуста — всё убрал из дневника.")
        return
    more = await worth_topping_up(session, user, profile, await day_kcal(session, user))
    sent = await message.answer(text, parse_mode="HTML", reply_markup=logged_keyboard(meal, ids, more=more))
    _cards[message.chat.id] = (sent.message_id, meal, ids, time.time() + CARD_WINDOW)
    await tidy.later(message.chat.id, sent.message_id, tidy.DAY)


@router.callback_query(F.data.startswith("fp:"))
async def pick_meal(call: CallbackQuery) -> None:
    """«Перекус ▾»: the card's row opens into the four meals."""
    _, code, packed = call.data.split(":", 2)
    await call.message.edit_reply_markup(reply_markup=logged_keyboard(CODE[code], unpack(packed), open=True, more=has_more(call.message.reply_markup)))
    await call.answer()


@router.callback_query(F.data == "fm:same")
async def same_meal(call: CallbackQuery) -> None:
    await call.answer("Запись уже здесь")


@router.callback_query(F.data.startswith("fm:"))
async def move_food(call: CallbackQuery) -> None:
    _, code, packed = call.data.split(":", 2)
    meal = CODE.get(code)
    async with SessionLocal() as session:
        user, profile = await me(session, call.from_user)
        await economy_v2.lock_if_managed(session,user.id)
        logs = list(await session.scalars(select(FoodLog).where(FoodLog.id.in_(unpack(packed)), FoodLog.user_id == user.id)))
        if not meal or not logs:
            await call.answer("Этих записей уже нет")
            return
        slot = clock.local(min(l.logged_at for l in logs)).strftime("%H:%M") if meal == "snack" else None
        moved = {(clock.local(l.logged_at).date(), l.meal_type) for l in logs}
        for log in logs:
            log.meal_type, log.snack_slot = meal, slot
        await session.flush()
        for day, was in moved | {(clock.today(), meal)}:  # the meal they left may be empty now
            await settle_meal_xp(session, user.id, day, was, commit=False)
        await session.commit()
        text, ids = await card_text(session, user, profile, meal, [l.id for l in logs])
    await call.message.edit_text(text, parse_mode="HTML", reply_markup=logged_keyboard(meal, ids, more=has_more(call.message.reply_markup)))
    card = open_card(call.message.chat.id)
    if card and card[0] == call.message.message_id:  # the next product joins the meal it was moved to
        _cards[call.message.chat.id] = (card[0], meal, ids, card[3])
    await call.answer(f"Перенёс в {MEALS[meal]}")


@router.callback_query(F.data.startswith("fu:"))
async def undo_food(call: CallbackQuery) -> None:
    async with SessionLocal() as session:
        user, _ = await me(session, call.from_user)
        await economy_v2.lock_if_managed(session,user.id)
        gone = (await session.execute(delete(FoodLog).where(FoodLog.id.in_(unpack(call.data[3:])), FoodLog.user_id == user.id)
                                          .returning(FoodLog.logged_at, FoodLog.meal_type))).all()
        await session.flush()
        for day, meal in {(clock.local(at).date(), m) for at, m in gone}:  # undone: the meal's XP goes back
            await settle_meal_xp(session, user.id, day, meal, commit=False)
        await session.commit()
    card = open_card(call.message.chat.id)
    if card and card[0] == call.message.message_id:
        _cards.pop(call.message.chat.id, None)
    await call.message.edit_text("↩ Отменено — из дневника убрал.")
    await call.answer()


@router.callback_query(F.data.startswith("ask:"))
async def ask_meal(call: CallbackQuery) -> None:
    meal = CODE.get(call.data[4:], "dinner")
    _asked[call.message.chat.id] = (meal, time.time() + 30 * 60)
    await call.message.answer(f"Напиши, что было на {MEALS[meal]}, — например «рыба 150 г, рис 100 г». Или скажи голосом, или пришли фото.")
    await call.answer()


@router.callback_query(F.data.startswith("rep:"))
async def repeat_meal(call: CallbackQuery) -> None:
    """"Как вчера" under a meal reminder: yesterday's same meal copied into today."""
    from backend.api.quick_food import CopyIn, copy_meal

    meal = CODE.get(call.data[4:])
    async with SessionLocal() as session:
        user, _ = await me(session, call.from_user)
        try:
            res = await copy_meal(CopyIn(from_day=clock.today() - timedelta(days=1), meal_type=meal),
                                  tg=tgd(call.from_user), session=session)
        except HTTPException as e:
            await call.answer(e.detail, show_alert=True)
            return
        eaten = await day_kcal(session, user)
    await call.message.answer(f"✅ {MEALS[meal].capitalize()} как вчера — записал {res['copied']} продукт(а). "
                              f"Сегодня {n(eaten)} ккал.", reply_markup=kb([app_button("Поправить в дневнике", "open=food")]))
    await call.answer("Записано")


@router.message(F.photo)
async def food_photo(message: Message, bot: Bot) -> None:
    photo = message.photo[-1]
    if (photo.file_size or 0) > 6 * 1024 * 1024:
        await message.answer("Фото слишком большое. Нужно до 6 МБ.")
        return
    data = (await bot.download(photo)).read()
    image = {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": base64.b64encode(data).decode()}}
    if "меню" in (message.caption or "").lower():  # a restaurant menu: what fits today, not a plate to log
        await menu_photo(message, image)
    else:
        await log_food(message, (message.caption or "")[:300], image)


@router.message(F.voice | F.video_note)
async def voice(message: Message) -> None:
    """A voice message is read like the same words typed: «гречка 150 и курица 200»."""
    if not Settings().speech_model or (message.voice or message.video_note).duration > speech.MAX_SECONDS:
        await message.answer(f"Скажи коротко, до {speech.MAX_SECONDS} секунд, или напиши текстом, например {EXAMPLE}.")
        return
    try:
        audio = await message.bot.download(message.voice or message.video_note)
        started = time.perf_counter()
        text = await asyncio.to_thread(speech.transcribe, audio.read())
        log.info("took speech %.0f ms", (time.perf_counter() - started) * 1000)
    except Exception:
        log.exception("voice")
        text = ""
    if not text:
        await message.answer(f"Не расслышал. Скажи ещё раз или напиши текстом, например {EXAMPLE}.")
        return
    await handle_text(message, spoken(text), heard=True)


def spoken(text: str) -> str:
    """Speech recognition's punctuation off what we parse: «Вода, 250 мл.» -> «Вода 250 мл», «гречка и курица» -> «гречка, курица»."""
    text = re.sub(r"(?<=[^\d\s])[.,]\s+(?=\d+(?:[.,]\d+)?\s*(?:г|гр|грамм\w*|кг|килограмм\w*|мл|миллилитр\w*|л|литр\w*)(?![а-яё]))",
                  " ", text, flags=re.I)
    return re.sub(r"\s+и\s+", ", ", text).strip().rstrip(".!…")[:300]


# ---- Water and weight ----

VOLUME = re.compile(r"([+−-]?)\s*(\d+(?:[.,]\d+)?)\s*(мл|ml|миллилитр\w*|л|l|литр\w*)?(?![а-яa-z])", re.I)
VESSEL = re.compile(r"(?:(\d+|пол)\s*)?(стакан|бутылк|кружк)\w*", re.I)
VESSEL_ML = {"стакан": 250, "бутылк": 500, "кружк": 300}


def water_amount(text: str) -> int | None:
    """Millilitres of water in a message, or None if it's about something else (then it's food).
    "+300", "500 мл", "вода 0,5 л", "выпил 2 стакана воды", "бутылка воды", "-250"."""
    t = norm(text).strip().rstrip(".!")
    t = re.sub(r"^(?:я\s+)?(?:вы|по)пил[аи]?\s+", "", t)
    t = re.sub(r"\bпол[\s-]?литр\w*", "0,5 л", t)  # «пол-литра воды», as people say it
    water_word = r"\bвод(?:а|ы|у|е|ой|ичк[аиу]|ички)\b"  # not "водка"
    about_water = re.search(water_word, t) is not None
    rest = re.sub(water_word, "", t).strip()
    if about_water and not rest:
        return GLASS_ML  # just "вода": a glass
    if m := VESSEL.fullmatch(rest):
        if not about_water:
            return None  # "стакан кефира" is food
        count = 0.5 if m[1] == "пол" else float(m[1] or 1)
        return round(count * VESSEL_ML[m[2].lower()])
    m = VOLUME.fullmatch(rest)
    if not m or not (about_water or m[1] or m[3]):
        return None  # a bare "300" isn't water; "300 мл", "+300" or "вода 300" are
    amount = float(m[2].replace(",", "."))
    unit = (m[3] or "").lower()
    if unit.startswith(("л", "l")) or (not unit and amount <= 5):  # "вода 1,5" means litres
        amount *= 1000
    ml = round(amount) * (-1 if m[1] in "−-" and m[1] else 1)
    return ml if 10 <= abs(ml) <= 5000 else None
WEIGHT = re.compile(r"^(?:вес|weight)\s*:?\s*(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:кг|kg)?$|^(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:кг|kg)$", re.I)


def water_keyboard(ml: int) -> InlineKeyboardMarkup | None:
    """Other usual amounts in one tap, and undo of the last one."""
    more = [InlineKeyboardButton(text=f"+{v} мл", callback_data=f"w:{v}") for v in (150, 330, 500) if v != ml]
    undo = [InlineKeyboardButton(text=f"↩ Убрать {ml} мл", callback_data=f"w:-{ml}")] if ml > 0 else []
    return kb(more, undo)


async def add_ml(session, tg_user, ml: int) -> dict:
    """The API takes up to 1 l per call: "1,5 л" goes in parts."""
    res, left = None, ml
    while left:
        part = max(-1000, min(1000, left))
        res = await add_water(WaterIn(delta_ml=part), tg=tgd(tg_user), session=session)
        left -= part
    return res


def water_line(ml: int, res: dict) -> str:
    sign = f"+{ml}" if ml > 0 else f"−{-ml}"
    done = " Норма на сегодня выполнена 🎉" if ml > 0 and res["ml"] >= res["goal_ml"] and res["ml"] - ml < res["goal_ml"] else \
        f" Ниже нормы, −{res['xp_revoked']} XP." if res.get("xp_revoked") else ""
    return f"💧 {sign} мл · {liters(res['ml'])} из {liters(res['goal_ml'])} л.{done}"


def norm_reached(ml: int, res: dict) -> bool:
    return ml > 0 and res["ml"] >= res["goal_ml"] > res["ml"] - ml


async def water(message: Message, ml: int) -> None:
    async with SessionLocal() as session:
        await me(session, message.from_user)
        res = await add_ml(session, message.from_user, ml)
    # with the pinned day card the answer is a 👌 on their message: the card shows the new total
    if await daycard.refresh(message.bot, message.chat.id, create=True) and await effects.react(message, "👌"):
        if norm_reached(ml, res) and not await stickers.send(message.bot, message.chat.id, "celebrate", effect="party"):
            await effects.send(message.bot.send_message, message.chat.id, "💧 Норма воды на сегодня выполнена! 🎉", effect="party")
        await tidy.later(message.chat.id, message.message_id, tidy.SOON)  # the 👌 flashes, then «+250 мл» goes: the card has the total
        return
    sent = await message.answer(water_line(ml, res), reply_markup=water_keyboard(ml))
    await tidy.later(message.chat.id, sent.message_id)
    await tidy.later(message.chat.id, message.message_id, tidy.SOON)


@router.callback_query(F.data.startswith("w:"))
async def water_button(call: CallbackQuery) -> None:
    delta = int(call.data[2:])
    async with SessionLocal() as session:
        await me(session, call.from_user)
        res = await add_ml(session, call.from_user, delta)
    if delta < 0:
        await call.message.edit_text(f"↩ Убрал {-delta} мл. 💧 {liters(res['ml'])} из {liters(res['goal_ml'])} л.")
    elif await daycard.refresh(call.message.bot, call.message.chat.id):  # the pinned card shows it: a toast is enough
        await call.answer(water_line(delta, res))
        if norm_reached(delta, res):
            await stickers.send(call.message.bot, call.message.chat.id, "celebrate", effect="party")
        return
    else:
        sent = await call.message.answer(water_line(delta, res), reply_markup=water_keyboard(delta))
        await tidy.later(call.message.chat.id, sent.message_id)
    await call.answer()


async def weight(message: Message, kg: float) -> None:
    if not 30 <= kg <= 300:
        await message.answer("Похоже на опечатку: вес от 30 до 300 кг.")
        return
    async with SessionLocal() as session:
        user, profile = await me(session, message.from_user)
        today = clock.today()
        prev = (await session.execute(
            select(BodyMeasurement.measured_on, BodyMeasurement.weight_kg).where(
                BodyMeasurement.user_id == user.id, BodyMeasurement.weight_kg.is_not(None), BodyMeasurement.measured_on < today)
            .order_by(BodyMeasurement.measured_on.desc()).limit(1))).first()
        m = await session.scalar(select(BodyMeasurement).where(BodyMeasurement.user_id == user.id, BodyMeasurement.measured_on == today)) \
            or BodyMeasurement(user_id=user.id, measured_on=today)
        m.weight_kg = kg  # only the weight: waist and the rest of today's entry stay
        session.add(m)
        if profile:
            profile.weight_kg = kg  # the latest weight drives the daily targets (same as the app)
        await session.commit()
        await award_xp(session, user.id, "body_measurement", f"measure:{today}")
        goal = profile and profile.target_weight_kg
    text = f"⚖️ Записал: {dec(kg)} кг."
    if prev:
        d = round(kg - prev[1], 1)
        text += f" {'+' if d > 0 else '−' if d < 0 else '±'}{dec(abs(d))} кг с {prev[0]:%d.%m}."
    if goal and abs(kg - goal) >= 0.1:
        text += f" До цели {dec(abs(kg - goal))} кг."
    await effects.react(message, "👌")
    await daycard.refresh(message.bot, message.chat.id)
    if goal and abs(kg - goal) < 0.1:  # the goal weight: Nex celebrates
        text += " Цель достигнута! 🏆"
        await stickers.send(message.bot, message.chat.id, "workout-done", effect="party")
    sent = await message.answer(text)
    await tidy.later(message.chat.id, sent.message_id)
    await tidy.later(message.chat.id, message.message_id, tidy.SOON)


@router.message(Command("water"))
async def water_cmd(message: Message, command: CommandObject) -> None:
    arg = (command.args or "").strip()
    ml = water_amount(f"вода {arg}") if arg else GLASS_ML
    await water(message, ml) if ml else await message.answer("Напиши количество, например /water 500 или «вода 0,5 л».")


@router.message(Command("weight"))
async def weight_cmd(message: Message, command: CommandObject) -> None:
    arg = (command.args or "").replace(",", ".").replace("кг", "").strip()
    try:
        await weight(message, float(arg))
    except ValueError:
        await message.answer("Напиши вес сообщением, например: вес 76,4")


# ---- Today and workout ----

async def today_text(session, user: User, profile: Profile) -> tuple[str, bool]:
    from backend.bot import todo

    today = clock.today()
    st = await todo.state(session, user, profile)
    t, goal = st["t"], st["goal"]
    left = goal["calories"] - t["kcal"]
    lines = [f"<b>Сегодня, {today:%d.%m}</b>\n",
             f"Еда <b>{n(t['kcal'])}</b> из {n(goal['calories'])} ккал · " + (f"осталось {n(left)}" if left > 0 else "норма набрана"),
             f"<i>Б {n(t['protein'])}/{n(goal['protein'])} · Ж {n(t['fat'])}/{n(goal['fat'])} · У {n(t['carbs'])}/{n(goal['carbs'])} г</i>",
             f"Вода <b>{liters(st['ml'])}</b> из {liters(st['water_goal'])} л"]
    missing = [MEALS[m] for m in ("breakfast", "lunch", "dinner") if m not in st["meals"]
               and clock.now().hour >= {"breakfast": 11, "lunch": 16, "dinner": 21}[m]]
    if missing:
        lines.append(f"Не записан: {', '.join(missing)}")
    if st["missed"]:
        lines.append("Прошлая тренировка пропущена, её можно сделать сейчас или перенести: /workout")
    elif st["plan_done"]:
        lines.append("Тренировка сделана ✓")
    elif st["trained"]:
        lines.append("Занятие записано. Тренировка по плану ещё впереди")
    elif st["workout"]:
        lines.append("Сегодня день тренировки — /workout")
    if st["sleep"]:
        lines.append(f"Сон: {todo.SLEEP_SHORT[st['sleep']].replace('<', 'меньше')}")
    for label, items in (("Привычки", st["habits"]), ("БАДы", st["supps"])):
        if items:
            lines.append(f"{label}: {sum(i['done'] for i in items)} из {len(items)}")
    return "\n".join(lines), st["trained"]


async def today_cmd(message: Message) -> None:
    async with SessionLocal() as session:
        user, profile = await me(session, message.from_user)
        if profile is None:
            await need_profile(message)
            return
        from backend.bot.reminders import eaten_today, protein_offer

        text, _ = await today_text(session, user, profile)
        _, card, _ = await day_greeting(session, user, profile, "")
        goal = await today_targets(session, user, profile)
        _, t = await eaten_today(session, user, local_start(clock.today()))
        short, picks = goal["protein"] - t["protein"], None
        if t["kcal"] and short >= goal["protein"] * 0.15:  # protein lags: one tap from their own usual foods
            _, picks = await protein_offer(session, user, short, goal["calories"] - t["kcal"], SHORT[guess_meal(clock.now().hour)])
    markup = kb(
        *[[InlineKeyboardButton(text=label, callback_data=data[3:])] for label, data in picks or []],
        [InlineKeyboardButton(text="🍽 Что поесть", callback_data="eat"), InlineKeyboardButton(text="💧 +250 мл", callback_data="w:250")],
        [InlineKeyboardButton(text="😴 Сон", callback_data="td:d:z")],
        [app_button("Открыть дневник", "open=food")])
    try:
        png = await asyncio.to_thread(posters.today, **card)
        await message.answer_photo(BufferedInputFile(png, "today.jpg"), caption=text, parse_mode="HTML", reply_markup=markup)
    except Exception:
        log.warning("today card failed, sending text", exc_info=True)
        await message.answer(text, parse_mode="HTML", reply_markup=markup)


async def next_workout(session, user: User, profile: Profile) -> ProgramDay | None:
    """The day the app shows as next: the one after the last completed day of the chosen (or recommended) program."""
    from backend.api.main import recommended_program

    program_id = user.program_id or ((await recommended_program(session, profile)) or {}).get("program_id")
    if not program_id:
        return None
    program = await session.scalar(select(Program).where(Program.id == program_id).options(
        selectinload(Program.days).selectinload(ProgramDay.items).selectinload(ProgramExercise.exercise)))
    if not program or not program.days:
        return None
    if program.cycle_weeks and program.owner_user_id == user.id:
        from backend.core.training_schedule import stored_cycle
        progress, _ = await stored_cycle(session, user, program, clock.now())
        day=next((d for d in program.days if d.id == progress["next_day_id"]), None)
        if day is not None:
            from backend.core.training_phases import phases_of,phase_for,project_day
            phase=phase_for(phases_of(program),progress['completed_by_day'][day.id]+1)
            if phase:
                return project_day(day,phase)
        return day
    ids = [d.id for d in program.days]
    last = await session.scalar(select(WorkoutLog.program_day_id).where(
        WorkoutLog.user_id == user.id, WorkoutLog.completed_at.is_not(None), WorkoutLog.program_day_id.in_(ids))
        .order_by(WorkoutLog.completed_at.desc()).limit(1))
    return program.days[(ids.index(last) + 1) % len(ids)] if last in ids else program.days[0]


def day_minutes(day: ProgramDay) -> int:
    """Use the same warmup, work, unilateral and rest estimate as the app."""
    from backend.core.training_quality import adaptive_minutes
    return adaptive_minutes([dict(source_id=getattr(getattr(i,"exercise",None),"source_id",None),sets=i.sets,
          reps=i.reps,rest_seconds=i.rest_seconds,unit=getattr(i,"unit","reps"),notes=getattr(i,"notes",None)) for i in day.items])


MONTHS = ("января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря")


async def day_greeting(session, user: User, profile: Profile, hello_name: str) -> tuple[str, dict, bool]:
    """/start of someone who has a plan: their actual day instead of a stock phrase.
    Returns the caption, the poster's arguments (posters.today) and whether today's workout is due."""
    from backend.api.daily import is_active, streak_state
    from backend.bot import todo

    today, hour = clock.today(), clock.now().hour
    word, emoji = (("Доброе утро", "☀️") if 5 <= hour < 12 else ("Добрый день", "👋") if hour < 17 else
                   ("Добрый вечер", "🌙") if hour < 23 else ("Привет", "🌙"))
    st = await todo.state(session, user, profile)
    eaten, t, ml, wgoal, day = st["meals"], st["t"], st["ml"], st["water_goal"], st["workout"]
    norm, left = st["goal"]["calories"], st["goal"]["calories"] - t["kcal"]
    streak, days = await streak_state(session, user, today)
    active_today = today in days and is_active(days[today])
    recent = [d for d, v in days.items() if today - timedelta(days=7) <= d < today and is_active(v)]
    away = not recent and clock.local(user.created_at).date() < today - timedelta(days=7)
    lines = [f"{word}, {hello_name}! {emoji}", ""]
    if away:
        lines.append("Рад тебя видеть! Начнём новую серию с сегодняшнего дня, план на месте: "
                     "напиши, что ешь, я посчитаю.")
        title = ("С возвращением", "начнём с сегодня")
    elif not eaten:
        lines.append("Сегодня пусто. Напиши завтрак, например «омлет из 2 яиц, кофе»." if hour < 12 else
                     f"Сегодня пусто. Напиши, что ешь, например {EXAMPLE}.")
        title = ("Сегодня", "пока пусто")
    else:
        lines.append(f"Сегодня {n(t['kcal'])} из {n(norm)} ккал, воды {liters(ml)} из {liters(wgoal)} л. " +
                     (f"Осталось {n(left)} ккал." if left > 0 else "Норма на сегодня набрана 👌"))
        title = ("Осталось", f"{n(left)} ккал") if left > 0 else ("Норма", "набрана")
    if not away and streak >= 2 and not active_today:
        lines.append(f"\n🔥 Серия {streak} {cards.plural_days(streak)} — запиши сегодня хоть что-то, и она продолжится.")
    elif streak >= 3 and active_today:
        lines.append(f"\n🔥 Серия {streak} {cards.plural_days(streak)}.")
    if st["missed"]:
        lines.append("\nПрошлая тренировка пропущена. Её можно сделать сейчас или перенести в приложении.")
    if day:
        lines.append(f"\n💪 По плану тренировка: {html.escape(day.day_name)} — ~{day_minutes(day)} мин.")
    card = {"title": title[0], "word": title[1], "eaten": t["kcal"], "goal": norm, "macros": todo.macros(st), "items": todo.tiles(st, streak),
            "date": f"{today.day} {MONTHS[today.month - 1]}"}
    return "\n".join(lines), card, day is not None


async def workout_cmd(message: Message) -> None:
    async with SessionLocal() as session:
        user, profile = await me(session, message.from_user)
        if profile is None:
            await need_profile(message)
            return
        day = await next_workout(session, user, profile)
        today = clock.today()
        trained = await session.scalar(select(WorkoutLog.id).where(WorkoutLog.user_id == user.id, WorkoutLog.completed_at.is_not(None),
                                                                   WorkoutLog.started_at >= local_start(today)).limit(1))
        if day is None:
            selected = await session.get(Program, user.program_id) if user.program_id else None
            msg = "Цикл завершён. История сохранена — выбери новую цель." if selected and selected.cycle_weeks and selected.owner_user_id == user.id else "Программа не выбрана. Выбери её в приложении."
            await message.answer(msg,
                                 reply_markup=kb([app_button("Выбрать программу", "open=workout")]))
            return
        from backend.core.training_schedule import training_due,active_assignment
        assignment=await active_assignment(session,user,clock.now())
        plan_trained=assignment["performed_today"] if assignment else bool(trained)
        rest = not await training_due(session,user,profile,clock.now())
        head = ("Прошлая тренировка пропущена. Сделай её сейчас или перенеси в приложении:" if assignment and assignment["status"]=="missed" else
                "💪 Сегодня тренировка уже сделана ✓ Следующая:" if plan_trained else
                "Занятие записано. Тренировка по плану ещё впереди:" if trained else
                "😌 Сегодня по плану отдых. Следующая тренировка:" if rest else "💪 Тренировка на сегодня:")
        sets = sum(i.sets for i in day.items)
        minutes = day_minutes(day)
        lines = [head, f"\n<b>{html.escape(day.day_name)}</b> — {len(day.items)} упр., ~{minutes} мин\n"]
        lines += [f"• {html.escape(i.exercise.name)} — {i.sets} × {html.escape(i.reps)}" for i in day.items[:8]]
        if len(day.items) > 8:
            lines.append(f"• и ещё {len(day.items) - 8}")
        from backend.bot.progress import muscle_lines
        if about := await muscle_lines(session, user, day):
            lines += ["", *about]
        lines.append(f"\nВсего {sets} {plural(sets, 'подход', 'подхода', 'подходов')}. Таймер отдыха и веса с прошлого раза — в приложении.")
        from backend.bot.reminders import workout_card
        card = await workout_card(session, user, profile, today)
    text = "\n".join(lines)
    markup = kb([app_button("Начать тренировку" if not trained else "Открыть тренировки", "open=workout")], [app_button("Готовность мышц", "open=readiness")])
    if len(text) <= 1000:  # a picture's caption holds 1024 characters
        try:
            await message.answer_photo(BufferedInputFile(await asyncio.to_thread(card), "workout.jpg"), caption=text, parse_mode="HTML", reply_markup=markup)
            return
        except Exception:
            log.warning("workout poster failed, sending text", exc_info=True)
    await message.answer(text, parse_mode="HTML", reply_markup=markup)


# ---- Tour ----

TOUR_CAPTIONS = ("Листай стрелками →", "", "", "", "Ответь на пару вопросов, и я соберу план: норму КБЖУ, воду и "
                 "программу тренировок. Это 2 минуты.")


def tour_keyboard(i: int) -> InlineKeyboardMarkup:
    last = len(cards.TOUR) - 1
    arrows = [InlineKeyboardButton(text="←", callback_data=f"tour:{(i - 1) % (last + 1)}"),
              InlineKeyboardButton(text="→", callback_data=f"tour:{(i + 1) % (last + 1)}")]
    return kb(arrows, [app_button("Заполнить анкету →")])


async def tour_card(tg_id: int, i: int) -> BufferedInputFile:
    async with SessionLocal() as session:
        user = await session.scalar(select(User).where(User.telegram_id == tg_id))
    theme = user.theme if user and user.theme in cards.THEMES else None
    png = await asyncio.to_thread(cards.tour, i, theme, user and user.accent)
    return BufferedInputFile(png, f"nextly-{i + 1}.png")


TOUR_POST = Path(__file__).resolve().parents[2] / ".tour_post"  # project root, git-ignored: {"chat_id", "ids"}
TOUR_INVITE = "Ответь на пару вопросов, и я соберу план: норму КБЖУ, воду и тренировки. Две минуты."


def tour_post() -> dict | None:
    try:
        post = json.loads(TOUR_POST.read_text(encoding="utf-8"))
        return post if post.get("chat_id") and post.get("ids") else None
    except (OSError, ValueError):
        return None


@router.callback_query(F.data == "tour")
async def tour(call: CallbackQuery, bot: Bot) -> None:
    """The owner's carousel post from the Nextly channel, copied (no "forwarded from"). Without that post, or if copying
    fails: the same slides as an album of our own (swipeable like the post)."""
    await call.answer()
    post = tour_post()
    if post:
        try:
            await bot.copy_messages(call.from_user.id, post["chat_id"], post["ids"])
            await call.message.answer(TOUR_INVITE, reply_markup=kb([app_button("Заполнить анкету →")]))
            return
        except Exception:
            log.warning("tour post copy failed, sending slides", exc_info=True)
    async with SessionLocal() as session:
        user = await session.scalar(select(User).where(User.telegram_id == call.from_user.id))
    theme = user.theme if user and user.theme in cards.THEMES else None
    squares = [await asyncio.to_thread(cards.tour_square, i, theme, user and user.accent) for i in range(len(cards.TOUR))]
    await call.message.answer_media_group([InputMediaPhoto(media=BufferedInputFile(png, f"nextly-{i + 1}.png")) for i, png in enumerate(squares)])
    await call.message.answer(TOUR_INVITE, reply_markup=kb([app_button("Заполнить анкету →")]))


_tour_parts: dict[str, list[int]] = {}  # media_group_id -> channel message ids, while an album arrives in parts


@owner.message(F.forward_origin.type == "channel", F.func(lambda m: m.from_user and m.from_user.id in alerts.admin_ids()))
async def save_tour_post(message: Message, bot: Bot) -> None:
    """The owner forwards the carousel post from the channel to the bot: it becomes the tour."""
    origin = message.forward_origin
    log.info("owner forwarded channel post %s/%s (group %s)", origin.chat.id, origin.message_id, message.media_group_id)
    group = message.media_group_id or str(origin.message_id)
    first = group not in _tour_parts
    _tour_parts.setdefault(group, []).append(origin.message_id)
    if not first:
        return
    await asyncio.sleep(2)  # the rest of the album arrives as separate messages
    ids = sorted(set(_tour_parts.pop(group)))
    TOUR_POST.write_text(json.dumps({"chat_id": origin.chat.id, "ids": ids}), encoding="utf-8")
    await message.answer(f"Сохранил пост из канала ({len(ids)} фото) как карусель для новичков. Вот как его увидят:")
    try:
        await bot.copy_messages(message.chat.id, origin.chat.id, ids)
    except Exception as e:
        await message.answer(f"Не получилось скопировать: {e}. Проверь, что бот — админ канала.")


@router.callback_query(F.data.startswith("tour:"))
async def tour_flip(call: CallbackQuery) -> None:
    i = int(call.data[5:]) % len(cards.TOUR) if call.data[5:].isdigit() else 0
    await call.answer()
    try:
        await call.message.edit_media(InputMediaPhoto(media=await tour_card(call.from_user.id, i), caption=TOUR_CAPTIONS[i] or None),
                                      reply_markup=tour_keyboard(i))
    except Exception:
        pass  # a double tap: "message is not modified"


# ---- "Что поесть?", "Как обычно", corrections in words, menu advice ----

def ideas_text(sug: dict) -> str:
    meal = sug["meal_type"]
    head = f"🍽 <b>Что поесть на {MEALS[meal]}</b>\n\nОсталось {n(sug['kcal_left'])} ккал" + \
        (f" и {n(sug['protein_left'])} г белка" if sug["protein_left"] > 10 else "") + "."
    lines = [head, ""]
    lines += [f"{i + 1}. {html.escape(o['title'])} — {n(o['kcal'])} ккал, Б {n(o['protein_g'])}" for i, o in enumerate(sug["options"])]
    lines.append("\nНажми номер — запишу.")
    return "\n".join(lines)


def ideas_keyboard(sug: dict) -> InlineKeyboardMarkup | None:
    row = []
    for i, o in enumerate(sug["options"]):
        data = f"ea:{SHORT[sug['meal_type']]}:" + ".".join(f"{_b36(it['product_id'])}x{round(it['amount_g'])}" for it in o["items"])
        if len(data.encode()) <= 64:
            row.append(InlineKeyboardButton(text=f"✓ {i + 1}", callback_data=data))
    return kb(row, [app_button("Открыть дневник", "open=food")])


async def eat_cmd(message: Message, tg_user) -> None:
    from backend.api.kitchen import meal_suggestions

    async with SessionLocal() as session:
        user, profile = await me(session, tg_user)
        if profile is None:
            await need_profile(message)
            return
        sug = await meal_suggestions(session, user, guess_meal(clock.now().hour))
    if sug["kcal_left"] < 150:
        await message.answer("На сегодня норма набрана 👌 Голодно? Овощи, кефир или чай.")
    elif not sug["options"]:
        await message.answer(f"Пока не из чего выбирать. Запиши пару дней еды, и начну подсказывать. Осталось {n(sug['kcal_left'])} ккал.")
    else:
        sent = await message.answer(ideas_text(sug), parse_mode="HTML", reply_markup=ideas_keyboard(sug))
        await tidy.later(message.chat.id, sent.message_id)


async def log_items(message: Message, tg_user, meal: str, items: list[dict]) -> None:
    """Products with their grams into a meal, then the usual card (open for more products)."""
    from backend.api.kitchen import BatchIn, log_batch

    async with SessionLocal() as session:
        user, profile = await me(session, tg_user)
        try:
            res = await log_batch(BatchIn(meal_type=meal, items=items), tg=tgd(tg_user), session=session)
        except HTTPException as e:
            await message.answer(f"Не записалось: {e.detail}")
            return
        card = open_card(message.chat.id)
        card = card if card and card[1] == meal else None
        await show_card(message, session, user, profile, meal, (card[2] if card else []) + res["ids"], "", card)


@router.callback_query(F.data == "eat")
async def eat_button(call: CallbackQuery) -> None:
    await call.answer()
    await eat_cmd(call.message, call.from_user)


@router.callback_query(F.data.startswith("ea:"))
async def eat_pick(call: CallbackQuery) -> None:
    _, code, packed = call.data.split(":", 2)
    items = []
    for part in packed.split("."):
        pid, _, grams = part.partition("x")
        if pid and grams.isdigit():
            items.append({"product_id": int(pid, 36), "amount_g": int(grams)})
    await call.answer("Записываю")
    try:
        await call.message.edit_reply_markup(reply_markup=None)  # one pick per list
    except Exception:
        pass
    if items:
        await log_items(call.message, call.from_user, CODE.get(code, "snack"), items)


@router.callback_query(F.data.startswith("sl:"))
async def shopping_tick(call: CallbackQuery) -> None:
    """A tap on an item of a shared shopping list (a family group or the private chat): bought / not bought, redrawn."""
    from backend.api.shopping import render, toggle
    from backend.api.social import name
    from backend.bot.outbox import family_actor_allowed, family_allowed, shopping_markup
    from backend.database.models import ShoppingList

    _, list_id, index = (call.data.split(":") + ["", ""])[:3]
    async with SessionLocal() as session:
        sl = await session.get(ShoppingList, int(list_id)) if list_id.isdigit() else None
        if sl is None or sl.chat_id != call.message.chat.id or not index.isdigit() or not await family_allowed(session, sl.user_id, sl.chat_id) or not await family_actor_allowed(session, getattr(call.from_user, "id", 0)) or not toggle(sl, int(index), (call.from_user.first_name or "кто-то")[:30]):
            await call.answer("Этот список уже не найти")
            return
        await session.commit()
        text, rows = render(sl, name(await session.get(User, sl.user_id)))
    item = sl.items[int(index)]
    await call.answer(f"✅ {item['name']} — куплено" if item["done"] else f"↩️ {item['name']} — снова в списке")
    try:
        await call.message.edit_text(text, parse_mode="HTML", reply_markup=shopping_markup(rows))
    except Exception:  # "message is not modified" after a double tap, or too old to edit
        pass


@router.callback_query(F.data.startswith("mv:"))
async def menu_vote(call: CallbackQuery) -> None:
    """👍 / 👎 under a dish of a menu sent to the family chat: counted, redrawn, and the sender's tastes follow."""
    from backend.api.saved_meal_plan import cast, render_poll
    from backend.api.social import name
    from backend.bot.outbox import family_actor_allowed, family_allowed, shopping_markup
    from backend.database.models import MenuPoll

    _, poll_id, index, vote = (call.data.split(":") + ["", "", ""])[:4]
    async with SessionLocal() as session:
        poll = await session.get(MenuPoll, int(poll_id)) if poll_id.isdigit() else None
        if poll is None or poll.chat_id != call.message.chat.id or not index.isdigit() or not await family_allowed(session, poll.user_id, poll.chat_id) or not await family_actor_allowed(session, call.from_user.id) or not await cast(session, poll, int(index), call.from_user.id, vote):
            await call.answer("Это голосование уже не найти")
            return
        await session.commit()
        text, rows = render_poll(poll, name(await session.get(User, poll.user_id)))
    mine = poll.dishes[int(index)]["votes"].get(str(call.from_user.id))
    await call.answer({"up": "👍 Учтём", "down": "👎 Учтём"}.get(mine, "Голос снят"))
    try:
        await call.message.edit_text(text, parse_mode="HTML", reply_markup=shopping_markup(rows))
    except Exception:  # "message is not modified" or too old to edit
        pass


@router.callback_query(F.data.startswith("kc:"))
async def norm_pick(call: CallbackQuery) -> None:
    """"Сделать норму 1950 ккал" under a plateau note: the accepted norm, as in the app's Реальный расход."""
    from backend.core.nutrition import MIN_CALORIES

    kcal = int(call.data[3:]) if call.data[3:].isdigit() else 0
    async with SessionLocal() as session:
        _, profile = await me(session, call.from_user)
        if profile is None or not MIN_CALORIES[profile.sex] <= kcal <= 6000:
            await call.answer("Не получилось — поменяй норму в приложении: Прогресс → Тело")
            return
        profile.kcal_override = kcal
        await session.commit()
    await call.answer("Готово")
    try:
        await call.message.edit_reply_markup(reply_markup=None)
    except Exception:
        pass
    await call.message.answer(f"✓ Новая норма — {kcal} ккал. Через две недели посмотрим, как пошёл вес. "
                              "Вернуть расчётную можно в приложении: Прогресс → Тело → Реальный расход.")


@router.callback_query(F.data.startswith("ka:"))
async def norm_undo(call: CallbackQuery) -> None:
    """"Вернуть 2400 ккал" under an automatic recalculation: the previous norm back and no more recalculations."""
    kcal = int(call.data[3:]) if call.data[3:].isdigit() else 0
    async with SessionLocal() as session:
        _, profile = await me(session, call.from_user)
        if profile is None:
            await call.answer()
            return
        profile.kcal_override = kcal or None  # 0: it was the formula norm
        profile.kcal_auto = False
        await session.commit()
    await call.answer("Вернул")
    try:
        await call.message.edit_reply_markup(reply_markup=None)
    except Exception:
        pass
    await call.message.answer("✓ Вернул прежнюю норму и выключил автопересчёт. Включить снова можно в приложении: "
                              "Прогресс → Тело → Реальный расход.")


@router.callback_query(F.data.startswith("us:"))
async def usual_pick(call: CallbackQuery) -> None:
    """"↻ Как обычно" under a meal reminder."""
    from backend.api.kitchen import usual_for

    meal = CODE.get(call.data[3:], "breakfast")
    async with SessionLocal() as session:
        user, _ = await me(session, call.from_user)
        usual = await usual_for(session, user, meal)
    await call.answer()
    if not usual:
        await call.message.answer(f"Сегодня {MEALS[meal]} уже записан — или привычного набора пока нет.")
        return
    await log_items(call.message, call.from_user, meal, [{"product_id": i["product_id"], "amount_g": i["amount_g"]} for i in usual["items"]])


REMOVE = re.compile(r"^(?:убери|удали|убрать|удалить|без|минус)\s+(.+)$", re.I)
AMEND = re.compile(r"^(?:(?:исправь|поправь|не)\s+)?(.+?)\s+(?:было|был|была|были|на|а)\s+(\d+(?:[.,]\d+)?)\s*(?:г|гр|грамм\w*|мл)?\.?$", re.I)
WAS_MEAL = re.compile(r"^(?:это\s+)?(?:был[аио]?\s+)?(?:на\s+)?(завтрак|обед|ужин|перекус)\w*$", re.I)
MEAL_WORD = {"завтрак": "breakfast", "обед": "lunch", "ужин": "dinner", "перекус": "snack"}


def which(logs: list[FoodLog], words: str) -> FoodLog | None:
    """The card's entry the user means by "хлеб" / "риса": the first word's stem against the product names."""
    w = norm(words).split()
    if not w:
        return None
    root = stem(w[0])[:4]
    return next((l for l in logs if any(x.startswith(root) for x in norm(l.product.name).split())), None)


async def correct(message: Message, text: str) -> bool:
    """"убери хлеб", "риса было 200", "это был обед": a fix to the open card. False when the text isn't one."""
    card = open_card(message.chat.id)
    if not card:
        return False
    mm, rm, am = WAS_MEAL.match(text), REMOVE.match(text), AMEND.match(text)
    if not (mm or rm or am):
        return False
    async with SessionLocal() as session:
        user, profile = await me(session, message.from_user)
        logs = list(await session.scalars(select(FoodLog).options(selectinload(FoodLog.product))
                                          .where(FoodLog.id.in_(card[2]), FoodLog.user_id == user.id).order_by(FoodLog.id)))
        meal = card[1]
        if mm:
            meal = MEAL_WORD[mm[1].lower()]
            slot = clock.local(min(l.logged_at for l in logs)).strftime("%H:%M") if meal == "snack" and logs else None
            for l in logs:
                l.meal_type, l.snack_slot = meal, slot
        else:
            target = which(logs, (rm or am)[1])
            if target is None:
                return False  # "без сахара" may be a new product after all: let it be food
            if rm:
                await session.delete(target)
                logs.remove(target)
            else:
                target.amount_g = max(1.0, min(3000.0, float(am[2].replace(",", "."))))
        await session.commit()
        await show_card(message, session, user, profile, meal, [l.id for l in logs], "", card)
    return True


def menu_advice(dishes: list[dict], kcal_left: float, protein_left: float, aim: float) -> str:
    """Which dishes of a menu fit what's left today: the best 3, and what would eat most of the day."""
    portions = []
    for d in dishes:
        g = d.get("portion_g") or 0
        if g:
            k = d["kcal"] * g / 100
            portions.append({**d, "pk": k, "pp": d["protein_g"] * g / 100})
    if not portions:
        return "В меню не нашёл блюд с весом порции — не могу посчитать. Попробуй сфотографировать страницу крупнее."
    fit = sorted((p for p in portions if p["pk"] <= aim * 1.1),
                 key=lambda p: abs(aim * 0.8 - p["pk"]) / max(aim, 1) - (0.5 * min(p["pp"], protein_left) / max(protein_left, 1)))[:3]
    heavy = sorted((p for p in portions if p["pk"] > kcal_left * 0.6), key=lambda p: -p["pk"])[:2]
    mark = lambda p: "≈" if p.get("estimated") else ""  # noqa: E731
    lines = [f"🧾 <b>Что взять</b> — осталось {n(kcal_left)} ккал" + (f", белка {n(protein_left)} г" if protein_left > 10 else "") + ":", ""]
    lines += [f"✅ {html.escape(p['name'])} — {mark(p)}{n(p['pk'])} ккал, Б {mark(p)}{n(p['pp'])}" for p in fit] or ["Под остаток ничего не влезает целиком — возьми половину порции или салат."]
    if heavy:
        lines.append("")
        lines += [f"⚠️ {html.escape(p['name'])} — {mark(p)}{n(p['pk'])} ккал, это {round(p['pk'] / max(kcal_left, 1) * 100)}% остатка" for p in heavy]
    if any(p.get("estimated") for p in portions):
        lines.append("\n≈ — оценка: КБЖУ в меню не напечатаны.")
    return "\n".join(lines)


async def menu_photo(message: Message, image: dict) -> None:
    from backend.api.ai import menu_dishes
    from backend.api.kitchen import meal_suggestions

    async with SessionLocal() as session:
        user, profile = await me(session, message.from_user)
        if profile is None:
            await need_profile(message)
            return
        wait = await message.answer("Читаю меню… 🔎")
        try:
            menu = await menu_dishes(session, user, image)
        except HTTPException as e:
            await wait.edit_text(f"Не получилось прочитать меню: {e.detail}")
            return
        meal = guess_meal(clock.now().hour)
        sug = await meal_suggestions(session, user, meal)
        goal = await today_targets(session, user, profile)
        aim = sug["kcal_left"] if meal == "dinner" else min(sug["kcal_left"], goal["calories"] * 0.4)
    await wait.delete()
    if not menu["items"]:
        await message.answer(html.escape(menu["note"] or "Не нашёл в фото блюд из меню."), parse_mode="HTML")
        return
    await message.answer(menu_advice(menu["items"], sug["kcal_left"], sug["protein_left"], aim), parse_mode="HTML")


# ---- Morning check-in: sleep and energy ----

SLEEP_BTN = (("<6 ч", 1), ("6–7", 2), ("7–8", 3), ("8+", 4))
QUALITY_BTN = (("😣 плохой", 1), ("😐 нормальный", 2), ("😴 крепкий", 3))
ENERGY_BTN = (("😩 мало сил", 1), ("🙂 норм", 2), ("💪 бодро", 3))


@router.callback_query(F.data.startswith("sn:"))  # not "sl:": that is the shopping list tap above, which would take these
async def sleep_pick(call: CallbackQuery) -> None:
    from backend.api.daily import save_checkin

    async with SessionLocal() as session:
        user, _ = await me(session, call.from_user)
        await save_checkin(session, user, int(call.data[3:]), None)
    label = dict((v, k) for k, v in SLEEP_BTN)[int(call.data[3:])]
    await edit(call, f"Сон: {label}. Каким он был?", kb([InlineKeyboardButton(text=t, callback_data=f"sq:{v}") for t, v in QUALITY_BTN]))
    await call.answer()


@router.callback_query(F.data.startswith("sq:"))
async def quality_pick(call: CallbackQuery) -> None:
    from backend.api.daily import save_checkin

    async with SessionLocal() as session:
        user, _ = await me(session, call.from_user)
        await save_checkin(session, user, None, None, int(call.data[3:]))
    label = dict((v, k) for k, v in QUALITY_BTN)[int(call.data[3:])].split(" ", 1)[1]
    head = (call.message.text or call.message.caption or "").split(". Каким", 1)[0]
    await edit(call, f"{head}, {label}. А как энергия сейчас?", kb([InlineKeyboardButton(text=t, callback_data=f"en:{v}") for t, v in ENERGY_BTN]))
    await call.answer()


@router.callback_query(F.data.startswith("en:"))
async def energy_pick(call: CallbackQuery) -> None:
    from backend.api.daily import checkin_insight, save_checkin

    async with SessionLocal() as session:
        user, _ = await me(session, call.from_user)
        await save_checkin(session, user, None, int(call.data[3:]))
        insight = await checkin_insight(session, user)
    text = (call.message.text or call.message.caption or "").split(" А как", 1)[0] + " " + dict((v, k) for k, v in ENERGY_BTN)[int(call.data[3:])] + ". Записал ✓"
    await edit(call, text + (f"\n\n💡 {insight}" if insight else ""), None)
    await call.answer()


# ---- Commands and buttons; any other text is food ----

@router.message(Command("eat"))
async def eat_command(message: Message) -> None:
    await eat_cmd(message, message.from_user)


@router.message(Command("help"))
async def help_cmd(message: Message) -> None:
    from backend.api.social import bot_username

    bot = bot_username()
    group = "\n\nРейтинг на весь чат друзей или семьи: /group." if bot else ""
    await message.answer(HELP + group, parse_mode="HTML", reply_markup=KEYBOARD)


GROUP_TEXT = ("👥 Соревнуйтесь всем чатом!\n\n"
              "Добавь меня в чат друзей, семьи или офиса, и я буду вести рейтинг недели по очкам Nextly: за тренировки, "
              "записи еды, воду и привычки.\n\n"
              "• в понедельник утром итоги и чемпион недели\n"
              "• в четверг сводка, кто кого догоняет\n"
              "• после чьей-то тренировки пишу в чат\n"
              "• общий список покупок из рациона, купленное отмечают кнопкой\n\n"
              "Кто ещё не в Nextly, присоединится по кнопке прямо из чата. Команды в чате: /top, /join, /leave.")


@router.message(Command("group"))
async def group_command(message: Message) -> None:
    from backend.api.social import bot_username

    bot = bot_username()
    button = [InlineKeyboardButton(text="👥 Выбрать чат", url=f"https://t.me/{bot}?startgroup=nextly")] if bot else None
    await message.answer(GROUP_TEXT, reply_markup=kb(button or []))


@router.message(Command("month"))
async def month_command(message: Message) -> None:
    from backend.api import monthly

    async with SessionLocal() as session:
        user, _ = await me(session, message.from_user)
        m = monthly.month_of(monthly.utc_today())
        t, rows = monthly.theme(m), await monthly.board(session, m)
    place = next((i for i, (u, _, _) in enumerate(rows) if u.id == user.id), None)
    head = f"{t['emoji']} Челлендж месяца — «{t['title']}». Цель: {monthly.days(t['goal'], t)}, за неё +100 XP.\n{t['hint']}"
    if place is None:
        text = f"{head}\n\nУчастников уже {len(rows)}. Присоединяйся, считается само по дневнику." if rows else f"{head}\n\nПрисоединяйся первым."
        button = "Участвовать"
    else:
        text = f"{head}\n\nУ тебя {monthly.days(rows[place][2], t)} — {monthly.places(rows)[place]}-е место из {len(rows)}."
        button = "Открыть рейтинг"
    await message.answer(text, reply_markup=kb([app_button(button, "open=month")]))


async def faq_text(item: dict, tg_user) -> str:
    """A ready answer with the person's own numbers in it."""
    from backend.api import faq_personal

    async with SessionLocal() as session:
        user, _ = await me(session, tg_user)
        return faq.render(item, faq_personal.line(item["id"], await faq_personal.load(session, user)))


def faq_topics() -> InlineKeyboardMarkup | None:
    topics = faq.data()["topics"]
    return kb(*[[InlineKeyboardButton(text=t["title"], callback_data=f"fq:{i}") for i, t in enumerate(topics) if i // 2 == row] for row in range((len(topics) + 1) // 2)])


@router.message(Command("faq"))
async def faq_cmd(message: Message) -> None:
    await message.answer("О чём хочешь узнать? Выбери тему или просто напиши вопрос.", reply_markup=faq_topics())


@router.callback_query(F.data.startswith("fq:"))
async def faq_pick(call: CallbackQuery) -> None:
    """fq:t - the topics; fq:<topic> - its questions; fq:<topic>:<n> - one answer."""
    topics, items = faq.data()["topics"], faq.shown()
    _, a, *b = call.data.split(":")
    if a == "t":
        await call.message.edit_text("О чём хочешь узнать? Выбери тему или просто напиши вопрос.", reply_markup=faq_topics())
    elif a.isdigit() and int(a) < len(topics):
        mine = [i for i in items if i["topic"] == topics[int(a)]["id"]]
        if b and b[0].isdigit() and int(b[0]) < len(mine):
            await call.message.edit_text(await faq_text(mine[int(b[0])], call.from_user), reply_markup=kb(
                [InlineKeyboardButton(text="← К вопросам темы", callback_data=f"fq:{a}")], [InlineKeyboardButton(text="← Все темы", callback_data="fq:t")]))
        else:
            await call.message.edit_text(topics[int(a)]["title"], reply_markup=kb(
                *[[InlineKeyboardButton(text=i["q"][:60], callback_data=f"fq:{a}:{n}")] for n, i in enumerate(mine)],
                [InlineKeyboardButton(text="← Все темы", callback_data="fq:t")]))
    await call.answer()


@router.message(Command("fast"))
async def fast_command(message: Message) -> None:
    from backend.api import fasting

    async with SessionLocal() as session:
        user, _ = await me(session, message.from_user)
        plan = await session.get(fasting.FastingPlan, user.id)
        st = plan and fasting.state(plan, await fasting.last_meal(session, user.id), clock.now())
    if not plan:
        await message.answer("Интервальное голодание пока не включено. Выбери схему (12:12, 14:10, 16:8 или 18:6) и время "
                             "окна в приложении — дальше я напомню, когда окно открывается и закрывается.",
                             reply_markup=kb([app_button("Настроить голодание", "open=fasting")]))
        return
    async with SessionLocal() as session:
        streak = fasting.series_text(await fasting.series(session, plan, user.id))
    await message.answer(fasting.text(plan, st) + (f"\n{streak}" if streak else ""), reply_markup=kb([app_button("Открыть таймер", "open=fasting")]))


@router.message(Command("stickers"))
async def stickers_command(message: Message) -> None:
    if not stickers.link():
        await message.answer("Стикеры Некса ещё готовятся — загляни чуть позже.")
        return
    await stickers.send(message.bot, message.chat.id, "happy")
    await message.answer("Это Некс 👋 Добавь его стикеры и отправляй друзьям:", reply_markup=kb(
        [InlineKeyboardButton(text="Добавить стикеры Некса", url=stickers.link())]))


@router.message(Command("today"))
async def today_command(message: Message) -> None:
    await today_cmd(message)


@router.message(Command("workout"))
async def workout_command(message: Message) -> None:
    await workout_cmd(message)


@router.message(F.text.in_(labels(BTN_TODAY)))
async def today_button(message: Message) -> None:
    await tidy.later(message.chat.id, message.message_id, tidy.SOON)  # the button's own «Сегодня» message: the answer is enough
    await today_cmd(message)


@router.message(F.text.in_(labels(BTN_WORKOUT)))
async def workout_button(message: Message) -> None:
    await tidy.later(message.chat.id, message.message_id, tidy.SOON)
    await workout_cmd(message)


@router.message(F.text.in_(labels(BTN_WATER)))
async def water_button_msg(message: Message) -> None:
    await water(message, GLASS_ML)


@router.message(F.text.in_(labels(BTN_FOOD)))
async def food_button(message: Message) -> None:
    await tidy.later(message.chat.id, message.message_id, tidy.SOON)
    sent = await message.answer(f"Напиши, что ешь, — например {EXAMPLE}.\n\nИли скажи голосом 🎙, или пришли фото тарелки 📸.",
                                reply_markup=kb([app_button("Открыть дневник", "open=food")]))
    await tidy.later(message.chat.id, sent.message_id)


@router.message(F.text)
async def any_text(message: Message) -> None:
    await handle_text(message, message.text.strip())


async def handle_text(message: Message, text: str, heard: bool = False) -> None:
    """A typed message or a voice one (`heard`): water, weight, a fix, a question or food — the same rules for both."""
    from backend.bot import habits, sleep, supplements

    if text.startswith("/"):
        await message.answer(HELP, parse_mode="HTML", reply_markup=KEYBOARD)
        return
    if re.fullmatch(r"(?:а\s+)?что\s+(?:мне\s+)?(?:поесть|съесть|покушать)\??", text.strip().lower()):
        await eat_cmd(message, message.from_user)
    elif await habits.by_text(message, text):
        pass
    elif await sleep.by_text(message, text):
        pass
    elif await supplements.by_text(message, text):
        pass
    elif await correct(message, text):
        pass
    elif (ml := water_amount(text)) is not None:
        await water(message, ml)
    elif m := WEIGHT.match(text):
        await weight(message, float((m[1] or m[2]).replace(",", ".")))
    elif nex.is_question(text) and (hit := faq.find(text)):  # a ready answer: free, no AI quota
        await message.answer(await faq_text(hit, message.from_user), reply_markup=kb([InlineKeyboardButton(text="Все вопросы", callback_data="fq:t")]))
    elif Settings().anthropic_api_key and nex.is_question(text):
        async with SessionLocal() as session:
            user, _ = await me(session, message.from_user)
            await nex.answer(message, session, user, text)
    elif len(text) > 300:
        await message.answer("Слишком длинно. Напиши короче, например " + EXAMPLE + ".")
    else:
        await log_food(message, text, heard=heard)


async def me_for_test(tg_id: int) -> None:
    """Tests: the account a first /start creates."""
    from types import SimpleNamespace

    async with SessionLocal() as session:
        await me(session, SimpleNamespace(id=tg_id, first_name="Тест", username=None, language_code="ru"))


@router.message()
async def anything_else(message: Message) -> None:
    """Stickers, files, a forwarded post, a kind of message the bot doesn't know yet: never silence."""
    if message.forward_origin and message.forward_origin.type == "channel":
        await message.answer("Пост из канала сохраняет как карусель только владелец бота. Если это ты — отправь /stats: "
                             "я пришлю твой Telegram ID и подскажу, что вписать в .env (ADMIN_IDS), затем перезапусти бота.")
    else:
        await message.answer(HELP, parse_mode="HTML", reply_markup=KEYBOARD)
