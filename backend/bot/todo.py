"""What is still undone today: one list in the day and one in the evening instead of a reminder per subject, with buttons that tick
things off right in it. An empty list sends nothing."""
import asyncio
from datetime import datetime, timedelta
from functools import partial

from aiogram import F, Router
from aiogram.types import BufferedInputFile, CallbackQuery, InputMediaPhoto
from sqlalchemy import select

from backend.api import fasting
from backend.api.daily import REMINDER_DEFAULTS, is_active, local_start, streak_state, water_goal
from backend.api.habits import habit_list, tick_from_bot
from backend.api.kitchen import usual_for
from backend.api.stats import today_targets
from backend.bot import posters, supplements
from backend.bot.cards import liters, num, plural_days
from backend.core import clock
from backend.core.training_schedule import active_assignment, training_due
from backend.database.db import SessionLocal
from backend.database.models import DailyCheckin, FastingPlan, Profile, ReminderSettings, User, WaterIntake, WorkoutLog

router = Router()
SLEEP_SHORT = {1: "< 6 ч", 2: "6–7 ч", 3: "7–8 ч", 4: "8+ ч"}
JUST = timedelta(minutes=90)  # a habit or supplement with its own time got its own reminder: the list leaves it alone for this long


def _hm(s: str) -> int:
    return int(s[:2]) * 60 + int(s[3:])


async def state(session, user: User, p: Profile) -> dict:
    """Everything the bot shows about today, from one place: the poster, the pinned card, the text and the reminders agree."""
    from backend.bot.chat import next_workout
    from backend.bot.reminders import eaten_today

    today = clock.today()
    meals, t = await eaten_today(session, user, local_start(today))
    trained = await session.scalar(select(WorkoutLog.id).where(WorkoutLog.user_id == user.id, WorkoutLog.completed_at.is_not(None),
                                                               WorkoutLog.started_at >= local_start(today)).limit(1))
    plan = await active_assignment(session, user, clock.now())  # a personal plan: another workout logged today doesn't close its own
    night = await session.get(DailyCheckin, (user.id, today))
    return {
        "meals": meals, "t": t, "goal": await today_targets(session, user, p),
        "ml": await session.scalar(select(WaterIntake.ml).where(WaterIntake.user_id == user.id, WaterIntake.day == today)) or 0,
        "water_goal": water_goal(p), "trained": bool(trained),
        "plan_done": plan["performed_today"] if plan else bool(trained), "missed": bool(plan) and plan["status"] == "missed",
        "workout": None if trained or not await training_due(session, user, p, clock.now()) else await next_workout(session, user, p),
        "sleep": night.sleep if night else None, "habits": await habit_list(session, user), "supps": await supplements.today(session, user.id),
    }


def macros(st: dict) -> list[tuple[str, float, float]]:
    return [(label, st["t"][k], st["goal"][k]) for label, k in (("Белки", "protein"), ("Жиры", "fat"), ("Углеводы", "carbs"))]


def tiles(st: dict, streak: int) -> list[tuple[str, str, str]]:
    """The six small tiles of the day's poster. Someone without supplements or habits sees no empty «0 из 0»."""
    done = lambda xs: f"{sum(x['done'] for x in xs)} из {len(xs)}"  # noqa: E731
    out = [("drop", f"{liters(st['ml'])} л", f"из {liters(st['water_goal'])} л"),
           ("dumbbell", "Сделана" if st["plan_done"] else "Записана" if st["trained"] else "Сегодня" if st["workout"] else "Отдых", "тренировка"),
           ("moon", SLEEP_SHORT.get(st["sleep"], "—"), "сон")]
    if st["habits"]:
        out.append(("check", done(st["habits"]), "привычки"))
    if st["supps"]:
        out.append(("pill", done(st["supps"]), "БАДы"))
    return out + [("flame", f"{streak} дн.", "серия")]


async def left(session, user: User, cfg, p: Profile, now: datetime, evening: bool) -> tuple[list[dict], list]:
    """The undone things: {kind, icon, label, value, share, line} in the order of what is harder to catch up with, and their buttons."""
    from backend.bot.reminders import MEALS, protein_offer

    st, rows, buttons = await state(session, user, p), [], []
    flag, minute = "e" if evening else "d", now.hour * 60 + now.minute
    add = lambda kind, icon, label, value, share, line: rows.append(  # noqa: E731
        {"kind": kind, "icon": icon, "label": label, "value": value, "share": share, "line": line})

    if cfg.workout and st["workout"]:
        name = st["workout"].day_name
        add("workout", "dumbbell", "Тренировка", name, 0, f"🏋️ Тренировка по плану: {name}" + (" (прошлая пропущена, можно перенести в приложении)" if st["missed"] else ""))
        buttons.append(("💪 Начать тренировку", "app:open=workout"))
    if cfg.meals:
        fast = await session.get(FastingPlan, user.id)
        at = {m: getattr(cfg, f"{m}_at") for m in MEALS}
        expected = [m for m in MEALS if _hm(at[m]) <= minute and (not fast or fasting.in_window(
            fast, now.replace(hour=int(at[m][:2]), minute=int(at[m][3:]))))]  # no «завтрак» when the window opens at noon
        missing = [m for m in expected if m not in st["meals"]]
        if missing:
            names = ", ".join(MEALS[m] for m in missing)
            add("food", "food", "Еда", names, 1 - len(missing) / len(expected), f"🍽 {'Не записан' if len(missing) == 1 else 'Не записаны'}: {names}")
            usual = await usual_for(session, user, missing[-1])
            buttons.append((f"↻ {MEALS[missing[-1]].capitalize()} как обычно · {round(usual['kcal'])} ккал", f"cb:us:{missing[-1][0]}") if usual
                           else (f"🍽 Записать {MEALS[missing[-1]]}", f"cb:ask:{missing[-1][0]}"))
        short = st["goal"]["protein"] - st["t"]["protein"]
        lags = short >= st["goal"]["protein"] * .15 if evening else \
            st["t"]["kcal"] >= st["goal"]["calories"] * .35 and st["t"]["protein"] < st["goal"]["protein"] * .4
        if st["meals"] and lags:
            line, picks = await protein_offer(session, user, short, st["goal"]["calories"] - st["t"]["kcal"], "s")
            add("protein", "bars", "Белок", f"{num(st['t']['protein'])} из {num(st['goal']['protein'])} г", st["t"]["protein"] / st["goal"]["protein"],
                f"🥩 Белка не хватает {round(short)} г{line.rstrip('.')}")
            buttons += (picks or [])[:1]
    if cfg.water and st["ml"] < st["water_goal"] * (.85 if evening else .5):
        value = f"{liters(st['ml'])} из {liters(st['water_goal'])} л"
        add("water", "drop", "Вода", value, st["ml"] / st["water_goal"], f"💧 Вода: {value}")
        buttons.append(("💧 +250 мл", f"cb:td:{flag}:w"))
    if cfg.habits:
        ripe = lambda at: at is None or _hm(at) <= minute - JUST.seconds // 60  # noqa: E731
        habits = [h for h in st["habits"] if ripe(h["remind_at"])]
        undone = [h for h in habits if not h["done"]]
        if undone:
            add("habits", "check", "Привычки", f"{len(habits) - len(undone)} из {len(habits)}", 1 - len(undone) / len(habits),
                "✅ Привычки: " + ", ".join(h["title"] for h in undone))
            for i, h in enumerate(undone[:4]):  # two in a row
                buttons.append((f"✓ {h['title']}"[:30], f"{'cbr' if i % 2 else 'cb'}:td:{flag}:h{h['id']}"))
        taken = [i for i in st["supps"] if ripe(i["at"])]
        open_ = [i for i in taken if not i["done"]]
        if open_:
            add("supps", "pill", "БАДы", f"{len(taken) - len(open_)} из {len(taken)}", 1 - len(open_) / len(taken),
                f"💊 БАДы: не отмечено {len(open_)}")
            buttons.append(("✓ БАДы принял" if len(open_) == 1 else f"✓ Все БАДы принял ({len(open_)})", f"cb:td:{flag}:s"))
    if cfg.checkin and not evening and not st["sleep"]:
        add("sleep", "moon", "Сон", "не отмечен", 0, "😴 Сон не отмечен")
        buttons.append(("😴 Отметить сон", f"cb:td:{flag}:z"))
    return rows, buttons


async def message(session, user: User, cfg, now: datetime, evening: bool) -> tuple[str, partial, list] | None:
    """Caption, poster and buttons of the list, or None when nothing is left."""
    p = await session.get(Profile, user.id)
    rows, buttons = await left(session, user, cfg, p, now, evening)
    head = "📋 Осталось на сегодня:" if evening else "📋 Половина дня позади. Осталось:"
    if evening and cfg.streak:
        n, days = await streak_state(session, user, now.date())
        if n and not is_active(days.get(now.date(), {"kcal": 0, "water_ml": 0, "workouts": 0})):
            head = f"🔥 Серия {n} {plural_days(n)} сгорит в полночь, хватит одной записи.\n\n{head}"
            if not rows:  # everything else is switched off in the settings, the streak isn't
                return head.split("\n")[0], partial(posters.streak, n, [today_on(days, now.date() - timedelta(days=i)) for i in range(6, -1, -1)], n, False), []
    if not rows:
        return None
    kinds = [r["kind"] for r in rows]
    if kinds == ["workout"]:  # the only thing left has a poster of its own
        from backend.bot.reminders import workout_card

        card = await workout_card(session, user, p, now.date())
    elif kinds == ["supps"]:
        card = supps_card(await supplements.today(session, user.id))
    else:
        card = partial(posters.todo, "Осталось", "на сегодня", [(r["icon"], r["label"], r["value"], r["share"]) for r in rows])
    return head + "\n\n" + "\n".join(r["line"] for r in rows), card, buttons


def today_on(days: dict, day) -> bool:
    return day in days and is_active(days[day])


def supps_card(items: list[dict]) -> partial:
    names = {"morning": "Утро", "day": "День", "evening": "Вечер", "night": "Перед сном"}
    slots = [(names[s], sum(i["done"] for i in items if i["slot"] == s), sum(i["slot"] == s for i in items)) for s in names]
    return partial(posters.supplements, [x for x in slots if x[2]])


def settings_of(cfg: ReminderSettings | None) -> ReminderSettings:
    return cfg or ReminderSettings(**REMINDER_DEFAULTS)


@router.callback_query(F.data.regexp(r"^td:[de]:(w|s|z|h\d{1,9})$"))
async def tick(call: CallbackQuery) -> None:
    """A button of the list: does the thing, then the list redraws itself without it."""
    from backend.bot import chat, daycard, reminders, sleep

    _, flag, what = call.data.split(":")
    if what == "z":
        await call.answer()
        await sleep.sleep_ask(call.message, call.from_user)
        return
    toast = "Отмечено ✓"
    async with SessionLocal() as s:
        user, _ = await chat.me(s, call.from_user)
        if what == "w":
            toast = chat.water_line(250, await chat.add_ml(s, call.from_user, 250))
        elif what == "s":
            now = f"{clock.now():%H:%M}"
            await supplements.mark(s, user.id, [(i["plan"], i["slot"]) for i in await supplements.today(s, user.id) if i["at"] <= now])
        else:
            await tick_from_bot(s, call.from_user.id, int(what[1:]))
    await call.answer(toast)
    async with SessionLocal() as s:
        user, p = await chat.me(s, call.from_user)
        fresh = p and await message(s, user, settings_of(await s.get(ReminderSettings, user.id)), clock.now(), flag == "e")
    text, card, buttons = fresh or ("Всё из списка сделано 🎉", posters.done, [])
    try:
        png = await asyncio.to_thread(card)
        await call.message.edit_media(InputMediaPhoto(media=BufferedInputFile(png, "todo.jpg"), caption=text),
                                      reply_markup=reminders.markup(buttons, lambda: None, chat.app_url()))
    except Exception:
        reminders.log.debug("list not redrawn", exc_info=True)  # a double tap or an old message; what was tapped is saved
    await daycard.refresh(call.message.bot, call.message.chat.id)
