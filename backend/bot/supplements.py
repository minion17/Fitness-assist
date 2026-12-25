"""Supplements in the chat: a list of the person's own, today's ticks, reminders at each intake's time.

Health data: kept only after a separate consent given here (the app's test diary has its own, `local-test-v1`), erased at once when it
is taken back, never shown to a coach, friends or groups, and never sent to the AI. No advice on doses."""
import re
from datetime import timedelta
from uuid import uuid4

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message
from pydantic import ValidationError
from sqlalchemy import select

from backend.api import legal
from backend.api.health_diary import MAX_PLANS, SLOTS, SupplementIn
from backend.bot import nex, tidy
from backend.bot.chat import BTN_SUPPS, edit, kb, labels, me
from backend.core import clock
from backend.database.db import SessionLocal
from backend.database.models import HealthDiaryRecord

router = Router()
router.message.filter(F.chat.type == "private")

VERSION = "bot-supplements-v1"  # a new text of CONSENT needs a new version: everyone is asked again
KEEP = timedelta(days=366)
SLOT_AT = {"morning": "09:00", "day": "14:00", "evening": "20:00", "night": "22:30"}
SLOT_RU = {"morning": "утро", "day": "день", "evening": "вечер", "night": "перед сном"}
CONSENT = (
    "💊 <b>Дневник БАДов</b>\n\nСписок добавок относится к данным о здоровье, поэтому нужно отдельное согласие.\n\n"
    "Храню названия, дозы, время и отметки о приёме, чтобы напоминать тебе и показывать статистику. Тренер, друзья и группы этого не видят, "
    "в ИИ эти данные не уходят.\n\nУдалить всё можно в любой момент кнопкой «Удалить всё» под списком: сотру сразу, из резервных копий "
    "данные исчезнут в течение 14 дней.\n\nДозы не советую и приём не назначаю, это вопрос к врачу."
)
HOWTO = "Напиши одним сообщением, что и когда пьёшь, например:\n«бады: витамин D 2000 МЕ утром, магний 400 мг в 21:30»"

ASKS = re.compile(r"^(?:мои\s+)?(?:бады?|добавки|таблетки)\W*$", re.I)
# «добавка» alone is also about food («добавка гречки»): it needs a colon or «добавь»
NEW = re.compile(r"^(?:(?:(?:добавь|новый|новые|мои)\s+)?бады?\s*[:\-–—]?\s+|(?:добавь|новая|новые|мои)\s+добавк[аиу]\s*:?\s+|добавк[аи]\s*:\s*)(.+)$", re.I | re.S)
TOOK = re.compile(r"^(?:отметь|отметила?|принял[аи]?|выпила?|пропила?|съела?|✓|✅)\s*:?\s*(.+)$", re.I | re.S)
ALL = re.compile(r"^(?:все\s+)?(?:бады?|добавки|таблетки)\W*$", re.I)
TIME = re.compile(r"(?:\bв\s+)?\b([01]?\d|2[0-3])[:.]([0-5]\d)\b")
WHEN = (("night", re.compile(r"\b(?:на\s+ночь|перед\s+сном|ночью)\b", re.I)), ("morning", re.compile(r"\b(?:утром|с\s+утра|за\s+завтраком|утро)\b", re.I)),
        ("day", re.compile(r"\b(?:дн[её]м|в\s+обед|за\s+обедом|день)\b", re.I)), ("evening", re.compile(r"\b(?:вечером|за\s+ужином|вечер)\b", re.I)))
DOSE = re.compile(r"\d+(?:[.,]\d+)?\s*(?:мкг|мг|г|гр|ме|iu|мл|шт|капс\w*|табл\w*|кап\w*|порци\w*|ложк\w*|ложек|пакетик\w*)\b\.?", re.I)


# ---- the text into a plan ----

def slot_of(hour: int) -> str:
    return "morning" if 4 <= hour < 12 else "day" if 12 <= hour < 17 else "evening" if 17 <= hour < 22 else "night"


def parse(text: str) -> tuple[list[dict], list[str]]:
    """«витамин D 2000 МЕ утром и вечером, магний в 21:30» -> plans in the shape of SupplementIn, and the parts that aren't one."""
    plans, bad = [], []
    for part in re.split(r"\s*(?:[;\n]|,(?!\d))\s*", text.strip().rstrip(".")):
        if not part:
            continue
        clocks = sorted(f"{int(h):02d}:{m}" for h, m in TIME.findall(part))
        rest, said = TIME.sub(" ", part), []
        for slot, rx in WHEN:
            if rx.search(rest):
                rest = rx.sub(" ", rest)
                said.append(slot)
        said.sort(key=SLOTS.index)
        # «вечером в 22:30» is one intake: a time belongs to the word next to it when there is one for each
        times = dict(zip(said, clocks)) if len(said) == len(clocks) else {slot_of(int(c[:2])): c for c in clocks}
        slots = {*said, *times}
        dose = DOSE.search(rest)
        name = " ".join((rest[:dose.start()] + " " + rest[dose.end():] if dose else rest).split())
        name = re.sub(r"(?:\s+(?:и|по|в))+$|^(?:и|по)\s+", "", name).strip(" .,-–—:")
        try:
            plan = SupplementIn(id=uuid4(), name=name[:1].upper() + name[1:], dose=dose[0].strip() if dose else "1 порция", slots=list(slots or {"morning"}), times=times)
            plans.append(plan.model_dump(mode="json"))
        except ValidationError:
            bad.append(part[:80])
    return plans, bad


# ---- data ----

async def record(session, user_id: int, lock: bool = False) -> HealthDiaryRecord | None:
    """The person's diary, only while the consent given in the chat stands."""
    q = select(HealthDiaryRecord).where(HealthDiaryRecord.user_id == user_id, HealthDiaryRecord.consent_version == VERSION)
    return await session.scalar(q.with_for_update().execution_options(populate_existing=True) if lock else q)


def intakes(row: HealthDiaryRecord | None) -> list[dict]:
    """Today's intakes in the order of the day: {plan, name, dose, slot, at, done}."""
    if row is None:
        return []
    day = clock.today().isoformat()
    done = {(r["planId"], r["slot"]) for r in row.intakes if r["day"] == day}
    out = [{"plan": p["id"], "name": p["name"], "dose": p["dose"], "slot": s, "at": p["times"].get(s) or SLOT_AT[s], "done": (p["id"], s) in done}
           for p in row.supplements for s in p["slots"]]
    return sorted(out, key=lambda i: (SLOTS.index(i["slot"]), i["at"]))


async def today(session, user_id: int) -> list[dict]:
    return intakes(await record(session, user_id))


async def mark(session, user_id: int, which: list[tuple[str, str]], done: bool = True) -> list[dict]:
    """Tick (or untick) today's (plan, slot) pairs; returns today's list. A pair that is no longer in the plan is ignored."""
    row = await record(session, user_id, lock=True)
    if row is None:
        return []
    day = clock.today()
    want = {(i["plan"], i["slot"]): i for i in intakes(row) if (i["plan"], i["slot"]) in set(which) and i["done"] != done}
    oldest = (day - KEEP).isoformat()
    kept = [r for r in row.intakes if r["day"] >= oldest and not (r["day"] == day.isoformat() and (r["planId"], r["slot"]) in want)]
    if done:
        kept += [{"planId": p, "day": day.isoformat(), "slot": s, "at": clock.now().isoformat(), "name": i["name"], "dose": i["dose"]} for (p, s), i in want.items()]
    row.intakes = kept
    await session.commit()
    return intakes(row)


async def taken_days(session, user_id: int, since, until) -> int:
    """Days of the period with at least one intake ticked."""
    row = await record(session, user_id)
    return len({r["day"] for r in row.intakes if since.isoformat() <= r["day"] <= until.isoformat()}) if row else 0


# ---- the chat ----

def view(items: list[dict], note: str = "", remove: bool = False) -> tuple[str, InlineKeyboardMarkup]:
    if not items:
        return f"{note}\n\n{HOWTO}".strip(), kb([InlineKeyboardButton(text="🗑 Отозвать согласие", callback_data="sp:wipe")])
    if remove:
        plans = {i["plan"]: i for i in items}
        return "Что убрать из списка?", kb(*[[InlineKeyboardButton(text=f"✕ {i['name']} · {i['dose']}"[:60], callback_data=f"sp:rm:{p}")] for p, i in plans.items()],
                                           [InlineKeyboardButton(text="🗑 Удалить всё", callback_data="sp:wipe")],
                                           [InlineKeyboardButton(text="← Назад", callback_data="sp:list")])
    n = sum(i["done"] for i in items)
    head = "Все БАДы на сегодня приняты 🎉" if n == len(items) else f"БАДы сегодня: {n} из {len(items)}. Нажми, чтобы отметить."
    rows = [[InlineKeyboardButton(text=f"{'✅' if i['done'] else '▫️'} {i['at']} · {i['name']} · {i['dose']}"[:60],
                                  callback_data=f"sp:t:{SLOTS.index(i['slot'])}:{int(not i['done'])}:{i['plan']}")] for i in items]
    return f"{note}\n{head}" if note else head, kb(*rows, [InlineKeyboardButton(text="Добавить", callback_data="sp:add"),
                                                           InlineKeyboardButton(text="Изменить", callback_data="sp:del")])


async def show(message: Message, items: list[dict], note: str = "") -> None:
    text, markup = view(items, note)
    sent = await message.answer(text, reply_markup=markup)
    await tidy.later(message.chat.id, sent.message_id)
    await tidy.later(message.chat.id, message.message_id, tidy.SOON)


async def ask_consent(message: Message) -> None:
    """In reply to the person's message: after «Согласен» the list they typed is saved without typing it again."""
    link = f'\n\n<a href="{url}">Политика конфиденциальности</a>' if (url := legal.privacy_url()) else ""
    await message.reply(CONSENT + link, parse_mode="HTML", reply_markup=kb(
        [InlineKeyboardButton(text="Согласен", callback_data="sp:ok"), InlineKeyboardButton(text="Не сейчас", callback_data="sp:no")]))


@router.message(Command("vitamins"))
@router.message(F.text.in_(labels(BTN_SUPPS)))
async def supplements_cmd(message: Message) -> None:
    async with SessionLocal() as s:
        user, _ = await me(s, message.from_user)
        row = await record(s, user.id)
        items = intakes(row)
    await show(message, items) if row else await ask_consent(message)


async def add(session, user_id: int, text: str) -> tuple[list[dict], str]:
    plans, bad = parse(text)
    row = await record(session, user_id, lock=True)
    old = {p["name"].casefold(): p for p in row.supplements}
    for p in plans:  # the same name again: a new dose or time, today's ticks stay
        if same := old.get(p["name"].casefold()):
            p["id"] = same["id"]
        old[p["name"].casefold()] = p
    if len(old) > MAX_PLANS:
        return intakes(row), f"В списке может быть до {MAX_PLANS} добавок."
    row.supplements = list(old.values())
    await session.commit()
    note = "Записал: " + ", ".join(f"{p['name']} ({', '.join(p['times'].get(s) or SLOT_RU[s] for s in p['slots'])})" for p in plans) + "." if plans else ""
    return intakes(row), f"{note} Не понял: {', '.join(bad)}.".strip() if bad else note


async def by_text(message: Message, text: str) -> bool:
    """Typed or spoken: «бады», «бады: магний 400 мг вечером», «принял магний», «выпил все бады». False: not about supplements."""
    if ASKS.match(text):
        await supplements_cmd(message)
        return True
    new, took = None if nex.is_question(text) else NEW.match(text), TOOK.match(text)  # «бады для сна помогают?» is a question
    if not new and not took:
        return False
    async with SessionLocal() as s:
        user, _ = await me(s, message.from_user)
        row = await record(s, user.id)
        if new:
            if row is None:
                await ask_consent(message)
                return True
            items, note = await add(s, user.id, new[1])
            await show(message, items, note)
            return True
        items = intakes(row)
        hits = items if ALL.match(took[1]) else named(took[1], items)
        if not hits:
            return False  # «выпил кофе» is a drink
        hits = due_first(hits)
        items = await mark(s, user.id, [(i["plan"], i["slot"]) for i in hits])
    await show(message, items, "Отметил: " + ", ".join(dict.fromkeys(i["name"] for i in hits)) + ".")
    return True


def due_first(hits: list[dict]) -> list[dict]:
    """Of a supplement taken several times a day, one tick: the latest unticked one whose time has come, else the first unticked."""
    now, out = f"{clock.now():%H:%M}", []
    for plan in dict.fromkeys(i["plan"] for i in hits):
        mine = [i for i in hits if i["plan"] == plan and not i["done"]]
        if mine:
            out.append(next((i for i in reversed(mine) if i["at"] <= now), mine[0]))
    return out or hits


def named(text: str, items: list[dict]) -> list[dict] | None:
    """The supplements a text names, or None unless every part of it is one."""
    from backend.bot.habits import _stems

    found = []
    for part in re.split(r"\s*,\s*|\s+и\s+", text.strip().rstrip(".!")):
        words = _stems(part)
        hit = [i for i in items if words and all(w in _stems(i["name"]) for w in words)]
        if len({i["plan"] for i in hit}) != 1:  # none, or two that fit: don't guess
            return None
        found += hit
    return found


@router.callback_query(F.data.startswith("sp:"))
async def tap(call: CallbackQuery) -> None:
    what, _, arg = call.data[3:].partition(":")
    note = toast = ""
    async with SessionLocal() as s:
        user, _ = await me(s, call.from_user)
        if what == "no":
            await call.answer()
            await edit(call, "Хорошо, без БАДов. Передумаешь — напиши «бады».", None)
            return
        if what == "ok":
            row = await s.get(HealthDiaryRecord, user.id, with_for_update=True)
            if row is None or row.consent_version != VERSION:
                row = row or HealthDiaryRecord(user_id=user.id)
                row.consent_version, row.consent_id, row.consent_at = VERSION, str(uuid4()), clock.now()
                row.labs, row.supplements, row.intakes = [], [], []
                s.add(row)
                legal.note(s, user, "supplements", True, VERSION)
                await s.commit()
            asked = NEW.match((call.message.reply_to_message.text or "").strip()) if call.message.reply_to_message else None
            items, note = await add(s, user.id, asked[1]) if asked else (intakes(row), "Готово, согласие записал.")
        elif await record(s, user.id) is None:
            await call.answer("Дневник БАДов выключен. Напиши «бады», чтобы включить", show_alert=True)
            return
        elif what == "wipe" and not arg:
            await call.answer()
            await edit(call, "Удалить список БАДов и все отметки? Вернуть их не получится.", kb(
                [InlineKeyboardButton(text="Удалить всё", callback_data="sp:wipe:yes"), InlineKeyboardButton(text="Оставить", callback_data="sp:list")]))
            return
        elif what == "wipe":
            await s.delete(await record(s, user.id, lock=True))
            legal.note(s, user, "supplements", False, VERSION)
            await s.commit()
            await call.answer()
            await edit(call, "Готово: список, отметки и согласие удалены.", None)
            return
        elif what == "rm":
            row = await record(s, user.id, lock=True)
            row.supplements = [p for p in row.supplements if p["id"] != arg]
            await s.commit()
            items, toast = intakes(row), "Убрал из списка"
        elif what == "t" and (m := re.fullmatch(r"([0-3]):([01]):([0-9a-f-]{36})", arg)):
            items = await mark(s, user.id, [(m[3], SLOTS[int(m[1])])], m[2] == "1")
        else:
            items = await today(s, user.id)
            note = HOWTO if what == "add" else ""
    await call.answer(toast or None)
    await edit(call, *view(items, note, remove=what in ("del", "rm") and bool(items)))


@router.callback_query(F.data.startswith("sr:"))
async def reminder_tap(call: CallbackQuery) -> None:
    """✓ under a reminder: ticks and drops the button; the last one closes the reminder."""
    m = re.fullmatch(r"sr:([0-3]):([0-9a-f-]{36})", call.data)
    if m:
        async with SessionLocal() as s:
            user, _ = await me(s, call.from_user)
            await mark(s, user.id, [(m[2], SLOTS[int(m[1])])])
    await call.answer("Отмечено ✓")
    rows = [r for r in (call.message.reply_markup.inline_keyboard if call.message.reply_markup else []) if r[0].callback_data != call.data]
    if any((b.callback_data or "").startswith("sr:") for r in rows for b in r):
        await edit(call, None, InlineKeyboardMarkup(inline_keyboard=rows))
    else:
        await edit(call, "💊 Принято ✓", None)
