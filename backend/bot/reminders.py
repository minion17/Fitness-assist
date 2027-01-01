"""Bot reminders: what is still undone (a list in the day and one in the evening, backend/bot/todo.py), habits and supplements at their
own time, the sleep question, Sunday summary.

`collect` decides what to send (pure DB logic, tested); `run` is the bot's background loop that sends it.
Reminder times are in each user's own timezone (the phone's).
"""
import asyncio
import contextvars
import re
import logging
from datetime import date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from functools import partial

from backend.database.food_history import nutrient_col
from backend.api import fasting
from backend.api import legal
from backend.api.daily import local_start
from backend.bot import cards, effects, posters, supplements, tidy, todo
from backend.core import alerts, clock
from backend.api.stats import today_targets
from backend.database.db import SessionLocal
from backend.database.models import (
    DailyCheckin, FastingPlan, FoodLog, Habit, HabitCheck, Product, Profile, ReminderSent, ReminderSettings, User, WaterIntake,
    WorkoutLog,
)

log = logging.getLogger("reminders")

MEALS = {"breakfast": "завтрак", "lunch": "обед", "dinner": "ужин"}
Render = partial  # a deferred card drawing: called in a worker thread just before sending
NO_CARD = Render(lambda: None)  # text-only message
# Extra buttons above "Открыть": (text, "cb:<callback data>") or (text, "app:<query>") — the Mini App opened with ?<query>
Buttons = list[tuple[str, str]] | None
SOFT_CAP = 3  # "nudges" per day (the two lists, tips); what the user set up or asked for is not counted
EXEMPT = ("weekly", "norm", "close", "fast_", "plan", "habits", "supps", "checkin", "onb")  # key suffixes: the week's summary, a plan, a habit's own time, the sleep question
WINDOW = timedelta(minutes=45)  # a reminder missed by a restart is still sent within this window, not hours later
LATE_WINDOW = timedelta(hours=3)  # ...and one held back by GAP within this one, then it's dropped
GAP = timedelta(minutes=90)  # between two reminders to one person: due together, they go out one by one through the day
ON_TIME = ("habits", "supps", "fast_", "weekly", "norm", "plan")  # keep their time: a habit's or a supplement's hour, the eating window, the week, a changed norm, the meal plan
_late = contextvars.ContextVar("late", default=False)  # due() with LATE_WINDOW: the pass for what GAP held back


def soft(key: str) -> bool:
    """A nudge that counts towards the daily cap (keys look like "2026-11-01:lunch")."""
    return not key.partition(":")[2].startswith(EXEMPT)


def due(at: str, now: datetime) -> bool:
    h, m = map(int, at.split(":"))
    start = now.replace(hour=h, minute=m, second=0, microsecond=0)
    return start <= now < start + (LATE_WINDOW if _late.get() else WINDOW)


async def eaten_today(session, user: User, start: datetime, until: datetime | None = None) -> tuple[set[str], dict[str, float]]:
    """Meal types logged since `start` (until `until`) and totals (kcal, protein, fat, carbs)."""
    rows = (await session.execute(
        select(FoodLog.meal_type, FoodLog.amount_g, nutrient_col("kcal"), nutrient_col("protein_g"), nutrient_col("fat_g"), nutrient_col("carbs_g"))
        .join(Product, Product.id == FoodLog.product_id)
        .where(FoodLog.user_id == user.id, FoodLog.logged_at >= start, *([FoodLog.logged_at < until] if until else []))
    )).all()
    totals = {k: sum(r[i + 2] * r[1] / 100 for r in rows) for i, k in enumerate(("kcal", "protein", "fat", "carbs"))}
    return {r[0] for r in rows}, totals


async def weekly_summary(session, user: User, today) -> tuple[str, str, Render, Buttons]:
    from backend.api.ai import weekly_tip
    from backend.core.nutrition import day_goals
    from backend.api.stats import daily_series, targets

    days = await daily_series(session, user, today - timedelta(days=6), today)
    goal = targets(await session.get(Profile, user.id))
    logged = [d for d in days if d["kcal"] > 0]
    day_goals(goal, await session.get(Profile, user.id), days)  # a training day has its own norm, as on the app's «Прогресс»
    in_norm = sum(1 for d in logged if goal and abs(d["kcal"] - d["goal"]) <= 0.1 * d["goal"])
    workouts = sum(d["workouts"] for d in days)
    lines = ["📊 Итоги недели", "", f"✅ {in_norm} из 7 дней в норме"]
    if logged:
        lines.append(f"🔥 Калории в среднем: {round(sum(d['kcal'] for d in logged) / len(logged)):,} ккал в день".replace(",", " "))
    lines.append(f"💪 Тренировок: {workouts}")
    ticks = await session.scalar(select(func.count()).where(HabitCheck.user_id == user.id, HabitCheck.day > today - timedelta(days=7)))
    if ticks:
        lines.append(f"🧩 Привычки: отмечены {ticks} {'раза' if ticks % 10 in (2, 3, 4) and ticks % 100 not in (12, 13, 14) else 'раз'}")
    from backend.bot.progress import sleep_line

    if sleep := await sleep_line(session, user, today - timedelta(days=6), today):
        lines.append(sleep)
    text = "\n".join(lines)
    from backend.api.findings import week_finding

    if found := await week_finding(session, user, today, days, goal):
        text += f"\n\n🔎 {found}"
    from backend.api.energy import plateau

    buttons: list = [("📊 Открыть прогресс", "app:open=progress"), ("📸 Неделя в историю", "app:open=story")]
    stuck = await plateau(session, user, await session.get(Profile, user.id))
    if stuck["plateau"]:  # more useful than a general tip this week
        text += "\n\n⚖️ Вес стоит две недели.\n" + "\n".join(stuck["plateau_tips"][:2])
        if stuck["plateau_kcal"]:
            buttons.insert(0, (f"Сделать норму {stuck['plateau_kcal']} ккал", f"cb:kc:{stuck['plateau_kcal']}"))
    elif tip := await weekly_tip(session, user):
        text = f"{text}\n\n{tip}"
    text = text[:1000]  # Telegram photo captions are limited to 1024 characters
    from backend.bot.progress import period_poster

    card = await period_poster(session, user, await session.get(Profile, user.id), today - timedelta(days=6), today, "недели")
    return f"{today}:weekly", text, card, buttons


async def habit_reminders(session, user: User, now: datetime) -> list[tuple[str, str, Render, Buttons]]:
    """Habits whose reminder time has come and that aren't ticked today: one message per time, a ✓ button each."""
    today = now.date()
    habits = list(await session.scalars(select(Habit).where(Habit.user_id == user.id, Habit.archived.is_(False),
                                                           Habit.remind_at.is_not(None)).order_by(Habit.id)))
    due_now = [h for h in habits if due(h.remind_at, now)]
    if not due_now:
        return []
    done = set(await session.scalars(select(HabitCheck.habit_id).where(HabitCheck.user_id == user.id, HabitCheck.day == today)))
    out = []
    for at in sorted({h.remind_at for h in due_now}):
        undone = [h for h in due_now if h.remind_at == at and h.id not in done]
        if undone:
            names = ", ".join(f"{h.emoji} {h.title}" for h in undone)
            out.append((f"{today}:habits{at}", f"⏰ Время привычки: {names}. Отметь здесь.",
                        Render(posters.todo, "Время", "привычки", [("check", h.title, "", 0) for h in undone]),
                        [(f"✓ {h.emoji} {h.title}"[:60], f"cb:hb:{h.id}") for h in undone]))
    return out


async def supplement_reminders(session, user: User, now: datetime) -> list[tuple[str, str, Render, Buttons]]:
    """Intakes whose time has come and that aren't ticked: one message per time. The words carry no names: a phone shows them on a locked screen."""
    items = await supplements.today(session, user.id)
    out = []
    for at in sorted({i["at"] for i in items if not i["done"] and due(i["at"], now)}):
        open_ = [i for i in items if i["at"] == at and not i["done"]]
        out.append((f"{now.date()}:supps{at}", f"💊 Время добавок. Не отмечено: {len(open_)}.", todo.supps_card(items),
                    [(f"✓ {i['name']} · {i['dose']}"[:60], f"cb:sr:{supplements.SLOTS.index(i['slot'])}:{i['plan']}") for i in open_]))
    return out


async def workout_card(session, user: User, p: Profile, today: date) -> Render:
    """The poster: this week's workouts done of those planned, and today's — time, rough burn, the day of the plan."""
    from backend.bot.chat import day_minutes, next_workout

    from backend.database.models import Program, ProgramDay
    from backend.core.training_schedule import upcoming_dates, stored_cycle

    monday = today - timedelta(days=today.weekday())
    program = await session.get(Program,user.program_id) if user.program_id else None
    planned=len(p.training_days or []) or p.sessions_per_week or (program.days_per_week if program else 1)
    where=[WorkoutLog.user_id==user.id, WorkoutLog.completed_at.is_not(None),
           WorkoutLog.started_at>=local_start(monday),WorkoutLog.started_at<local_start(monday+timedelta(days=7))]
    if program and program.owner_user_id==user.id and program.cycle_weeks:
        where.append(WorkoutLog.program_day_id.in_(select(ProgramDay.id).where(ProgramDay.program_id==program.id)))
        if program.training_schedule:
            started=(program.training_assignment_state or {}).get("started_on")
            first=max(monday,date.fromisoformat(started)) if started else monday
            dates=upcoming_dates(program.training_schedule,first,7)
            planned=sum(monday<=d<monday+timedelta(days=7) for d in dates)
    if program and program.owner_user_id==user.id and program.cycle_weeks:
        progress,_=await stored_cycle(session,user,program,clock.now(),include_dates=True)
        done=sum(monday.isoformat()<=d<(monday+timedelta(days=7)).isoformat() for d in progress["performed_dates"])
    else:
        starts=(await session.scalars(select(WorkoutLog.started_at).where(*where))).all()
        done=len({clock.local(at).date() for at in starts})
    day = await next_workout(session, user, p)
    minutes = day_minutes(day) if day else p.session_minutes or 45
    kcal = round(5 * float(p.weight_kg or 70) * minutes / 60)  # rough strength estimate, not measured
    return Render(posters.workout, done, planned, minutes, kcal, day.day_name if day else "Своя")


async def day_one(session, user: User, today) -> tuple[str, str, Render, Buttons]:
    """The evening of the first day: what got logged, and one small step for tomorrow."""
    eaten, t = await eaten_today(session, user, local_start(today))
    ml = await session.scalar(select(WaterIntake.ml).where(WaterIntake.user_id == user.id, WaterIntake.day == today)) or 0
    if eaten or ml:
        parts = [f"записано приёмов пищи: {len(eaten)}, {round(t['kcal'])} ккал" if eaten else "", f"воды {cards.liters(ml)} л" if ml else ""]
        text = f"🌙 Первый день с Nextly: {', '.join(p for p in parts if p)}.\n\nЗавтра повтори, со второго дня уже легче."
    else:
        text = ("🌙 Первый день позади, а записей нет.\n\nЗавтра начни с завтрака: напиши «овсянка 60 г, банан», "
                "остальное посчитаю.")
    return "onb:day1", text, NO_CARD, None


async def protein_offer(session, user: User, short: float, kcal_left: float, meal: str) -> tuple[str, Buttons]:
    """" — из твоего: творог 5% 200 г (+34 г)…" and a one-tap button for each; generic advice without a diary yet."""
    from backend.api.kitchen import protein_picks
    from backend.bot.chat import _b36

    picks = await protein_picks(session, user, kcal_left)
    if not picks:
        return " — творог, яйца или курица закроют.", None
    line = " — из того, что ты обычно ешь: " + ", ".join(f"{p['name'].lower()} {p['amount_g']} г (+{p['protein']} г)" for p in picks) + "."
    return line, [(f"+ {p['name']} {p['amount_g']} г · {p['protein']} г белка", f"cb:ea:{meal}:{_b36(p['product_id'])}x{p['amount_g']}")
                  for p in picks]


GROUP_TIP_AT = "19:30"  # not on Sunday: that evening has the week's summary


async def group_tip(session, user: User, today: date) -> tuple[str, str, Render, Buttons] | None:
    """Once ever, when they've settled in (a week with Nextly, 3+ active days of the last 7) and aren't in a group
    chat yet: the bot in their friends' / family / office chat. "onb:group" keeps it to one message."""
    from backend.api.social import bot_username
    from backend.database.models import GroupMember, XpEvent

    if await session.scalar(select(GroupMember.user_id).where(GroupMember.user_id == user.id).limit(1)):
        return None
    active = await session.scalar(select(func.count(func.distinct(func.date(XpEvent.created_at)))).where(
        XpEvent.user_id == user.id, XpEvent.created_at >= local_start(today - timedelta(days=6))))
    bot = bot_username()
    if active < 3 or not bot:
        return None
    return ("onb:group", "👥 Неделя с Nextly позади. Дальше держаться проще компанией.\n\nДобавь меня в чат друзей, семьи или офиса: "
            "буду вести рейтинг недели, в понедельник объявлять чемпиона, а в четверг подначивать отстающих. "
            "Кто ещё не в Nextly, присоединится по кнопке из чата.",
            NO_CARD, [("👥 Добавить в чат", f"url:https://t.me/{bot}?startgroup=nextly")])


PLAN_END_AT = "18:30"


async def plan_ending(session, user: User, today: date) -> tuple[str, str, Render, Buttons] | None:
    """The evening before a saved meal plan's last day: time to make the next one and do the shopping."""
    from backend.api.saved_meal_plan import plan_end_day
    from backend.database.models import SavedMealPlan

    row = await session.get(SavedMealPlan, user.id)
    end = plan_end_day(row.payload) if row else None
    if end != today + timedelta(days=1) or row.payload.get("queued"):  # the next one is already waiting
        return None
    return (f"plan_end:{end}", "🥗 Завтра последний день рациона. Составлю следующий с теми же настройками и новыми блюдами, "
            "а список покупок отправишь себе или в чат семьи и купишь всё заранее.",
            NO_CARD, [("Составить следующий рацион", "app:open=renew"), ("Повторить эти блюда", "app:open=plan")])


PLAN_MORNING_AT = "08:30"
PLAN_COOK_AT = "20:30"
SLOTS = {"breakfast": "Завтрак", "lunch": "Обед", "snack": "Перекус", "dinner": "Ужин"}
# plan ingredients that are usually kept frozen: the evening before, they go to the fridge
FROZEN = frozenset({"chicken", "rawChicken", "turkey", "rawTurkey", "beef", "mince", "liver", "fish", "pollock", "cod", "rawCod"})
DEFROST = " Мясо или рыбу из морозилки переложи в холодильник."


async def plan_reminders(session, user: User, now: datetime) -> list[tuple[str, str, Render, Buttons]]:
    """The saved meal plan in the chat: the morning's menu, and in the evening what to cook tomorrow."""
    from backend.api.saved_meal_plan import day_on, promote, restrictions_changed
    from backend.database.models import SavedMealPlan

    row = await session.get(SavedMealPlan, user.id)
    if not row:
        return []
    today = now.date()
    out = []
    if due(PLAN_MORNING_AT, now):
        day, _ = day_on(row.payload, today)
        if day and day.get("meals") and not await restrictions_changed(session, user, promote(row.payload, today) or row.payload):
            lines = [f"{SLOTS.get(m.get('meal'), '')}: {m.get('name')}" + (" (вчерашний ужин)" if m.get("repeat") and m.get("meal") == "lunch" else "")
                     for m in day["meals"]]
            kcal = round(sum(float(m.get("nutrition", {}).get("kcal", 0)) for m in day["meals"]))
            out.append((f"{today}:plan", "🥗 Сегодня по рациону:\n" + "\n".join(lines) + f"\n≈ {kcal} ккал. Съеденное отмечай галочкой в дневнике.",
                        NO_CARD, [("Открыть рацион", "app:open=plan")]))
    if due(PLAN_COOK_AT, now):
        tomorrow, today_day = day_on(row.payload, today + timedelta(days=1))
        cook = [m for m in (tomorrow or {}).get("meals", []) if m.get("meal") in ("lunch", "dinner") and not m.get("repeat")]
        if cook and not await restrictions_changed(session, user, promote(row.payload, today + timedelta(days=1)) or row.payload):
            batch = row.payload.get("input", {}).get("cookingMode") == "batch"
            daily = row.payload.get("input", {}).get("cookingMode") == "daily"
            names = " и ".join(f"«{m.get('name')}»" for m in cook)
            frozen = any(i.get("productId") in FROZEN for m in cook for i in m.get("ingredients", []) if isinstance(i, dict))
            if batch:
                n = row.payload.get("input", {}).get("batchDays") or 2
                text = f"🍳 Завтра готовим на {n} {'дня' if n < 5 else 'дней'} вперёд: {names}. Проверь, что продукты дома."
            elif daily and any(m.get("meal") == "dinner" for m in cook):
                text = f"🍳 Завтра на ужин {names}. Готовь сразу 2 порции: вторая — обед на следующий день."
            else:
                text = f"🍳 Завтра по рациону готовим {names}. Проверь, что продукты дома."
            text += DEFROST if frozen else ""
            out.append((f"{today}:plancook", text, NO_CARD, [("Рецепт и продукты", "app:open=plan")]))
    return out


async def day_three_tip(session, user: User) -> tuple[str, str, Render, Buttons]:
    """Day 3: one feature they haven't tried yet."""
    from backend.database.models import AiRequest, Friendship

    if not await session.scalar(select(AiRequest.id).where(AiRequest.user_id == user.id, AiRequest.kind == "meal_photo").limit(1)):
        text = "📸 Совет: еду можно не писать, а сфотографировать. Пришли фото тарелки, я разберу блюда и посчитаю калории."
    elif not await session.scalar(select(FoodLog.id).join(Product, Product.id == FoodLog.product_id)
                                  .where(FoodLog.user_id == user.id, Product.barcode.is_not(None)).limit(1)):
        text = "🏷 Совет: продукты из магазина быстрее записывать по штрихкоду: Питание → сканер."
    elif not await session.scalar(select(Friendship.user_id).where(Friendship.user_id == user.id).limit(1)):
        text = "🤝 Совет: с другом держаться проще. Пригласи его: Прогресс → Друзья. Там же рейтинг недели и дуэли."
    else:
        text = "💡 /today покажет, сколько съедено и сколько осталось на сегодня."
    return "onb:tip3", text, NO_CARD, None


async def nudges(session, now: datetime) -> list[tuple[User, str, str]]:
    """Started the bot but no questionnaire yet: a reminder after 3 hours and a last one the next day. Then silence."""
    rows = await session.scalars(select(User).outerjoin(Profile, Profile.user_id == User.id)
                                 .where(Profile.user_id.is_(None), User.created_at > now - timedelta(hours=48)))
    out = []
    for user in rows:
        if legal.ready() and not legal.agreed(user):
            continue
        clock.use_tz(user.device_tz)
        local, age = clock.local(now), now - user.created_at
        if timedelta(hours=3) <= age < timedelta(hours=20) and 9 <= local.hour < 21:
            out.append((user, "onb:n1", "Осталась пара вопросов: рассчитаем норму КБЖУ и покажем ориентиры тренировок. Две минуты."))
        elif age >= timedelta(hours=20) and 12 <= local.hour < 20:
            out.append((user, "onb:n2", "Последнее напоминание, обещаю: анкета займёт 2 минуты, а дальше я сам буду считать "
                                        "калории по фото и тексту. Неинтересно? Просто не отвечай, больше не напишу."))
    clock.use_tz(None)
    return out


async def fasting_reminders(session, user: User, plan: FastingPlan, now: datetime) -> list[tuple[str, str, Render, Buttons]]:
    """The window opens: how long the fast was; 30 minutes before it closes: protein still to eat."""
    today, out = now.date(), []
    if due(plan.eat_from, now):
        st = fasting.state(plan, await fasting.last_meal(session, user.id), now)
        out.append((f"{today}:fast_open", f"🍽 Окно питания открылось (до {fasting.eat_to(plan)}). "
                    + (f"Голод {st['fasted_h']:g} ч позади. " if st["fasted_h"] >= 10 else "") + "Начни с белка."
                    + (f"\n{s}" if (s := fasting.series_text(await fasting.series(session, plan, user.id))) else ""),
                    NO_CARD, [("🍽 Что поесть?", "cb:eat")]))
    close = (datetime.strptime(fasting.eat_to(plan), "%H:%M") - timedelta(minutes=30)).strftime("%H:%M")
    if due(close, now):
        _, t = await eaten_today(session, user, local_start(today))
        p = await session.get(Profile, user.id)
        left = (await today_targets(session, user, p))["protein"] - t["protein"]
        out.append((f"{today}:fast_close", f"⏳ Через 30 минут, в {fasting.eat_to(plan)}, окно питания закрывается. "
                    + (f"Белка осталось ~{round(left / 5) * 5} г , успей добрать." if left >= 20 else "Норма белка на сегодня почти добрана 👍"),
                    NO_CARD, None))
    return out


async def candidates(session, user: User, cfg: ReminderSettings, now: datetime) -> list[tuple[str, str, Render, Buttons]]:
    """(key, caption, card, buttons) of reminders that are due for this user right now and still make sense."""
    today = now.date()
    out = []
    fast = await session.get(FastingPlan, user.id)
    if fast and fast.remind:
        out += await fasting_reminders(session, user, fast, now)
    first_day = clock.local(user.created_at).date() == today
    for evening, at in ((False, cfg.lunch_at), (True, cfg.dinner_at)):
        key = f"{today}:todo_{'e' if evening else 'd'}"
        if due(at, now) and not (evening and first_day) and not await session.get(ReminderSent, (user.id, key)):  # the first evening has day_one
            found = await todo.message(session, user, cfg, now, evening)
            if found:
                out.append((key, *found))
    if due(cfg.weekly_at or "19:00", now):  # the norm from their own data, once a week (energy.recalc keeps the pace)
        # shortcut: users without enough data are re-measured each minute of the window; cache the miss if users grow to thousands
        from backend.api.energy import recalc, recalc_text

        p = await session.get(Profile, user.id)
        changed = await recalc(session, user, p) if p else None
        if changed:
            out.append((f"{today}:norm", recalc_text(changed), NO_CARD, [("Открыть расчёт", "app:open=progress")]))
    if getattr(cfg, "weekly", True) and now.weekday() == 6 and due(cfg.weekly_at or "19:00", now):
        out.append(await weekly_summary(session, user, today))
    if due(cfg.streak_at, now) and first_day:
        out.append(await day_one(session, user, today))
    if cfg.checkin and due(cfg.checkin_at, now) and not await session.get(DailyCheckin, (user.id, today)):
        from backend.bot.sleep import nights

        out.append((f"{today}:checkin", "☀️ Доброе утро! Некс на связи: как спалось?", Render(posters.sleep, await nights(session, user)),
                    [("<6 ч", "cb:sn:1"), ("6–7", "cbr:sn:2"), ("7–8", "cbr:sn:3"), ("8+", "cbr:sn:4")]))
    if clock.local(user.created_at).date() == today - timedelta(days=2) and due("13:00", now):
        out.append(await day_three_tip(session, user))
    if now.weekday() != 6 and due(GROUP_TIP_AT, now) and clock.local(user.created_at).date() <= today - timedelta(days=7):
        tip = await group_tip(session, user, today)
        if tip:
            out.append(tip)
    if cfg.meals:
        out += await plan_reminders(session, user, now)
    if due(PLAN_END_AT, now):
        ending = await plan_ending(session, user, today)
        if ending:
            out.append(ending)
    out += await habit_reminders(session, user, now) + await supplement_reminders(session, user, now)
    return out


async def collect(session, now: datetime) -> list[tuple[int, str, Render, Buttons]]:
    """(telegram_id, caption, card, buttons) to send now. Each reminder is recorded first, so it is sent at most once."""
    rows = await session.execute(
        select(User, ReminderSettings).join(Profile, Profile.user_id == User.id)  # registered users only
        .outerjoin(ReminderSettings, ReminderSettings.user_id == User.id)
    )
    messages = []
    for user, cfg in rows.all():
        if legal.ready() and not legal.agreed(user):
            continue
        clock.use_tz(user.device_tz)
        cfg = todo.settings_of(cfg)
        day = clock.local(now).date()
        sent = (await session.execute(select(ReminderSent.key, ReminderSent.sent_at).where(
            ReminderSent.user_id == user.id, ReminderSent.key.like(f"{day}:%")))).all()
        nudged = sum(soft(k) for k, _ in sent)
        last = max((at for _, at in sent if at <= now), default=None)
        local = clock.local(now)
        fresh = await candidates(session, user, cfg, local)
        # due now first; if none went and the gap allows, the oldest of those GAP held back earlier today
        for late in (False, True):
            if late:
                if last and now - last < GAP:
                    break
                token = _late.set(True)
                try:
                    fresh = await candidates(session, user, cfg, local)
                finally:
                    _late.reset(token)
            for key, text, card, buttons in fresh:
                on_time = key.partition(":")[2].startswith(ON_TIME)
                if soft(key) and nudged >= SOFT_CAP:
                    continue  # not recorded as sent: it goes out later only if its window is still open, and by then the day is just as full
                if last and now - last < GAP and not on_time:
                    continue  # too soon after the last one: held back, the late pass sends it when the gap is over (checked again then)
                fresh_key = await session.scalar(
                    insert(ReminderSent).values(user_id=user.id, key=key, sent_at=now).on_conflict_do_nothing().returning(ReminderSent.key))
                if fresh_key:
                    nudged += soft(key)
                    last = now
                    messages.append((user.telegram_id, text, card, buttons))
    clock.use_tz(None)
    for user, key, text in await nudges(session, now):
        fresh = await session.scalar(
            insert(ReminderSent).values(user_id=user.id, key=key).on_conflict_do_nothing().returning(ReminderSent.key))
        if fresh:
            messages.append((user.telegram_id, text, NO_CARD, None))
    await session.commit()
    return messages


def markup(buttons: Buttons, keyboard, app_url: str):
    """Extra buttons (one per row; "cbr:" joins the previous row) above the usual "Открыть" keyboard."""
    from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, WebAppInfo

    rows = []
    for text, action in buttons or []:
        kind, _, value = action.partition(":")
        if kind == "cbr" and rows:
            rows[-1].append(InlineKeyboardButton(text=text, callback_data=value))
        elif kind in ("cb", "cbr"):
            rows.append([InlineKeyboardButton(text=text, callback_data=value)])
        elif kind == "url":
            rows.append([InlineKeyboardButton(text=text, url=value)])
        elif app_url.startswith("https://"):
            rows.append([InlineKeyboardButton(text=text, web_app=WebAppInfo(url=f"{app_url}{'&' if '?' in app_url else '?'}{value}"))])
    base = keyboard()
    rows += base.inline_keyboard if base else []
    return InlineKeyboardMarkup(inline_keyboard=rows) if rows else None


async def run(bot, keyboard, app_url=lambda: "") -> None:
    """Check once a minute; never let one failure stop the loop."""
    from aiogram.exceptions import TelegramForbiddenError
    from aiogram.types import BufferedInputFile

    while True:
        try:
            async with SessionLocal() as session:
                batch = await collect(session, datetime.now().astimezone())
            for chat_id, text, card, buttons in batch:
                try:
                    try:
                        png = await asyncio.to_thread(card)  # ~0.3 s of drawing: keep it off the event loop
                    except Exception:
                        log.warning("card for %s failed, sending text only", chat_id, exc_info=True)
                        png = None
                    kb = markup(buttons, keyboard, app_url())
                    # a strong week («5 из 7 дней в норме» and up) arrives with fire on top
                    good = text.startswith("📊 Итоги недели") and (m := re.search(r"(\d) из 7 дней в норме", text)) and int(m.group(1)) >= 5
                    if png:
                        sent = await effects.send(bot.send_photo, chat_id, BufferedInputFile(png, "card.png"), caption=text, reply_markup=kb,
                                                  effect="fire" if good else None)
                    else:
                        sent = await bot.send_message(chat_id, text, reply_markup=kb)
                    if not text.startswith("📊 Итоги недели"):  # a reminder, card or plain, is stale in a few hours; the weekly summary stays
                        await tidy.later(chat_id, sent.message_id)
                except TelegramForbiddenError:
                    log.info("user %s blocked the bot", chat_id)  # nothing to do; they can /start again
                except Exception:
                    log.warning("reminder to %s failed", chat_id, exc_info=True)
                await asyncio.sleep(0.05)  # stay far below Telegram's 30 msg/s limit
        except Exception as e:
            log.exception("reminder loop failed")
            await alerts.report("бот: напоминания", alerts.describe(e))
        await asyncio.sleep(60)


