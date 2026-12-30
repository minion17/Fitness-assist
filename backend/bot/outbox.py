"""Sends what the API queued in `outbox` (friend joined, duel news, share cards) and closes finished duels."""
import asyncio
from html import escape
import logging

from sqlalchemy import func, select

from backend.api import legal
from backend.api.challenges import finish_challenges
from backend.api.coach import weekly_summaries
from backend.api.groups import group_posts
from backend.api.leagues import finish_leagues
from backend.api.monthly import finish_months
from backend.api.social import (
    finish_duels,
    name,
    pending_messages,
    reward_invites,
    week_numbers,
)
from backend.api.stats import badge_posters
from backend.api.teams import team_results
from backend.bot import cards, posters
from backend.core import alerts, barcode_misses, clock
from backend.database.db import SessionLocal
from backend.database.models import CoachLink, GroupChat, GroupMember, User

log = logging.getLogger("outbox")


async def share_card(session, user: User) -> bytes:
    clock.use_tz(user.device_tz)
    w = await week_numbers(session, user)
    clock.use_tz(None)
    return await asyncio.to_thread(posters.share, name(user), w["streak"], w["week_xp"], w["workouts"], w["level"])


async def month_card(session, user: User) -> bytes:
    """The challenge-of-the-month card (the same picture as for Stories): for desktop, where Stories don't exist."""
    from backend.api.monthly import story_numbers
    from backend.api.social import bot_username

    m = await story_numbers(session, user)
    theme = user.theme if user.theme in cards.THEMES else None
    return await asyncio.to_thread(cards.story_month, name(user), m, bot_username(), theme, user.accent)


def shopping_markup(rows):
    from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup

    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=t, callback_data=d) for t, d in row] for row in rows])


async def family_allowed(session, user_id: int, chat_id: int) -> bool:
    """Author must still control the original destination and have current consent."""
    user = await session.get(User, user_id)
    if user is None or (legal.ready() and not legal.agreed(user)):
        return False
    if user.telegram_id == chat_id:
        return True
    group = await session.scalar(select(GroupChat).where(GroupChat.chat_id == chat_id, GroupChat.active.is_(True)))
    return bool(group and await session.get(GroupMember, (group.id, user.id)))


async def family_actor_allowed(session, telegram_id: int) -> bool:
    if not legal.ready():
        return True  # legacy preview; published mode never accepts unconsented names or voting IDs
    user = await session.scalar(select(User).where(User.telegram_id == telegram_id))
    return bool(user and legal.agreed(user))


async def send_shopping(bot, session, m) -> None:
    from backend.api.shopping import render
    from backend.database.models import ShoppingList

    sl = await session.get(ShoppingList, int(m.text))
    if sl is None or sl.user_id != m.user_id or sl.chat_id != m.telegram_id or not await family_allowed(session, sl.user_id, sl.chat_id):
        return
    text, rows = render(sl, name(await session.get(User, sl.user_id)))
    sent = await bot.send_message(m.telegram_id, text, parse_mode="HTML", reply_markup=shopping_markup(rows))
    sl.message_id = sent.message_id
    await session.commit()


async def send_poll(bot, session, m) -> None:
    from backend.api.saved_meal_plan import render_poll
    from backend.database.models import MenuPoll

    poll = await session.get(MenuPoll, int(m.text))
    if poll is None or poll.user_id != m.user_id or poll.chat_id != m.telegram_id or not await family_allowed(session, poll.user_id, poll.chat_id):
        return
    text, rows = render_poll(poll, name(await session.get(User, poll.user_id)))
    sent = await bot.send_message(m.telegram_id, text, parse_mode="HTML", reply_markup=shopping_markup(rows))
    poll.message_id = sent.message_id
    await session.commit()


async def send_group(bot, session, m) -> None:
    from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError
    from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup

    from backend.api.groups import join_link
    from backend.database.models import GroupChat

    g = await session.scalar(select(GroupChat).where(GroupChat.chat_id == m.telegram_id, GroupChat.active.is_(True)))
    if g is None or legal.ready():
        return  # unstructured public text has no subject/member provenance; fail closed
    link = join_link(g)
    markup = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="Открыть Nextly", url=link)]]) if link else None
    try:
        await bot.send_message(m.telegram_id, m.text, reply_markup=markup)
    except (TelegramForbiddenError, TelegramBadRequest) as e:  # removed from the chat, or the chat is gone
        log.info("group %s unreachable: %s", m.telegram_id, e)
        if g:
            g.active = False
            await session.commit()


async def pdf_allowed(session, user: User | None, telegram_id: int) -> bool:
    """Re-check authorization at delivery, not only when the request was queued."""
    if user is None or (legal.ready() and not legal.agreed(user)):
        return False
    if user.telegram_id == telegram_id:
        return True
    coach = await session.scalar(select(User).where(User.telegram_id == telegram_id))
    if coach is None or (legal.ready() and not legal.agreed(coach)):
        return False
    return bool(await session.scalar(select(CoachLink.id).where(
        CoachLink.client_id == user.id, CoachLink.coach_id == coach.id)))


async def send_report(bot, session, m) -> None:
    from aiogram.types import BufferedInputFile

    from backend.api.report import gather
    from backend.bot.report import render
    from backend.database.models import ClientIntake

    user = await session.get(User, m.user_id)
    if not await pdf_allowed(session, user, m.telegram_id):
        return
    clock.use_tz(user.device_tz)
    try:
        # a coach gets allergies and injuries only if the client shared the health questionnaire
        intake = await session.get(ClientIntake, user.id)
        data = await gather(session, user, int(m.text), health=m.telegram_id == user.telegram_id or bool(user.health_consent_at and intake and intake.share_with_coach))
    finally:
        clock.use_tz(None)
    pdf = await asyncio.to_thread(render, data)
    await bot.send_document(m.telegram_id, BufferedInputFile(pdf, f"nextly-report-{data['since']:%Y-%m-%d}-{data['until']:%Y-%m-%d}.pdf"),
                            caption=f"📄 Отчёт за {m.text} {cards.plural_days(int(m.text))} для врача, диетолога или тренера: масса тела и обхваты с ориентирами, "
                                    "нормы и реальный расход, питание по дням и дневник за последние 2 недели, тренировки, вода и сон. "
                                    "Перешли этот файл специалисту.")


async def send_intake(bot, session, m) -> None:
    """The client's questionnaire as a PDF: to the client (to forward) or, shared, to their coach."""
    from aiogram.types import BufferedInputFile

    from backend.api.social import name
    from backend.bot.intake import render
    from backend.database.models import ClientIntake, Profile

    user, row = await session.get(User, m.user_id), await session.get(ClientIntake, m.user_id)
    if not await pdf_allowed(session, user, m.telegram_id):
        return
    if not row or not user.health_consent_at or (m.telegram_id != user.telegram_id and not row.share_with_coach):
        return  # withdrawn in the meantime
    p, person = await session.get(Profile, user.id), []
    if p:
        person = [("Пол", "мужской" if p.sex == "male" else "женский"), ("Возраст", f"{clock.today().year - p.birth_year} лет"), ("Рост", f"{p.height_cm} см"),
                  ("Вес", f"{p.weight_kg:g} кг".replace(".", ","))]
    pdf = await asyncio.to_thread(render, {"name": name(user), "person": person, "form": row.data})
    await bot.send_document(m.telegram_id, BufferedInputFile(pdf, f"nextly-anketa-{clock.today():%Y-%m-%d}.pdf"),
                            caption="📋 Анкета клиента: спортивный опыт, здоровье, анализы и образ жизни. Данные внесены клиентом, это не медицинское заключение.")


async def send_export(bot, session, m) -> None:
    from aiogram.types import BufferedInputFile

    from backend.api.feedback import build_export

    user = await session.get(User, m.user_id)
    if user is None or user.telegram_id != m.telegram_id:
        return
    clock.use_tz(user.device_tz)
    try:
        data = await build_export(session, user)
    finally:
        clock.use_tz(None)
    await bot.send_document(m.telegram_id, BufferedInputFile(data, f"nextly-{clock.today():%Y-%m-%d}.zip"),
                            caption="📦 Все твои данные: анкета, питание, вес и замеры, вода, сон, привычки, тренировки, согласия. Таблицы CSV открываются в Excel и Google Таблицах. В файле есть личное, не пересылай его незнакомым.")


async def send_plan(bot, session, m) -> None:
    """General guidance after the first questionnaire, never an activated training plan."""
    from backend.api.daily import water_goal
    from backend.api.main import recommended_program
    from backend.api.stats import targets
    from backend.bot import chat
    from backend.database.models import Profile, Program

    user = await session.get(User, m.user_id)
    profile = await session.get(Profile, m.user_id)
    if profile is None:
        return
    goal = targets(profile)
    program_id = user.program_id or ((await recommended_program(session, profile)) or {}).get("program_id")
    program = program_id and await session.get(Program, program_id)
    days = ", ".join(chat.DAYS[d] for d in sorted(profile.training_days or []))
    lines = ["🎯 <b>Твои ориентиры готовы</b>\n"]
    if clock.today().year - profile.birth_year <= 18:
        lines.append("Для твоего возраста норму питания нужно уточнить со специалистом.")
    else:
        lines += [f"Калории: <b>{chat.n(goal['calories'])} ккал</b> в день",
                  f"Белки {chat.n(goal['protein'])} г · Жиры {chat.n(goal['fat'])} г · Углеводы {chat.n(goal['carbs'])} г",
                  f"Вода: {chat.liters(water_goal(profile))} л"]
    if program and user.program_id:
        lines.append(f"Выбранная программа: «{escape(program.name)}»" + (f" · {days}" if days else ""))
    elif program:
        lines.append(f"Можно посмотреть готовую программу «{escape(program.name)}» в разделе «Тренировки». Выбор за тобой.")
    else:
        lines.append("В разделе «Тренировки» выбери готовую программу. Индивидуальный план можно настроить отдельно.")
    lines.append(f"\n🍽 Еду записывай прямо здесь, в чате:\n✍️ напиши, например {chat.EXAMPLE}\n🎙 скажи голосом\n📸 пришли фото тарелки\n"
                 "Посчитаю и запишу в дневник.\n\nБыстрые действия — на кнопках внизу 👇")
    await bot.send_message(m.telegram_id, "\n".join(lines), parse_mode="HTML", reply_markup=chat.KEYBOARD)
    await session.commit()


async def send_poster(bot, chat_id: int, text: str, card: dict, markup=None) -> None:
    """The text under its poster; a text too long for a caption, or a poster that can't be drawn, goes as a message."""
    from aiogram.types import BufferedInputFile

    try:
        jpg = await asyncio.to_thread(posters.queued, card)
    except Exception:
        log.warning("poster %s failed", card.get("kind"), exc_info=True)
        await bot.send_message(chat_id, text, reply_markup=markup)
        return
    fits = len(text.encode("utf-16-le")) // 2 <= 1024  # Telegram counts UTF-16 units
    await bot.send_photo(chat_id, BufferedInputFile(jpg, "nextly.jpg"), caption=text if fits else None, reply_markup=markup if fits else None)
    if not fits:
        await bot.send_message(chat_id, text, reply_markup=markup)


async def named_agreed(session, about: list[int] | None) -> bool:
    if about is None:
        return False
    people = list(await session.scalars(select(User).where(User.id.in_(about)))) if about else []
    return len(people) == len(about) and all(legal.agreed(u) for u in people)


async def send_pending(bot, keyboard) -> None:
    from aiogram.exceptions import TelegramForbiddenError
    from aiogram.types import BufferedInputFile

    async with SessionLocal() as session:
        for m in await pending_messages(session):
            m.sent_at = func.now()  # marked even if sending fails: a broken message must not block the queue
            await session.commit()
            try:
                if legal.ready() and m.kind not in ("alert", "export", "shoplist", "menupoll", "group"):
                    recipient = await session.scalar(select(User).where(User.telegram_id == m.telegram_id))
                    if recipient is None or not legal.agreed(recipient):
                        continue
                    if m.kind in ("share", "month_card", "month_end", "shoptip", "plan") and m.user_id != recipient.id:
                        continue
                    # a text that names others goes out only while every one of them agrees; an unchecked one (null) never does
                    if m.kind == "text" and not await named_agreed(session, m.about):
                        continue
                if m.kind == "share" and m.user_id:
                    png = await share_card(session, await session.get(User, m.user_id))
                    await bot.send_photo(m.telegram_id, BufferedInputFile(png, "nextly.png"), caption=m.text)
                    await bot.send_message(m.telegram_id, "☝️ Перешли карточку другу — по ссылке в подписи он сразу попадёт к тебе в друзья.")
                elif m.kind in ("month_card", "month_end") and m.user_id:
                    try:
                        png = await month_card(session, await session.get(User, m.user_id))
                    except Exception:  # no card (they left the challenge?): the final still arrives as text
                        log.warning("month card for %s failed", m.user_id, exc_info=True)
                        await bot.send_message(m.telegram_id, m.text, reply_markup=keyboard())
                        continue
                    from backend.bot import effects
                    await effects.send(bot.send_photo, m.telegram_id, BufferedInputFile(png, "nextly-month.png"), caption=m.text[:1024],
                                       reply_markup=keyboard() if m.kind == "month_end" else None, effect="party" if m.kind == "month_end" else None)
                    if m.kind == "month_card":
                        await bot.send_message(m.telegram_id, "☝️ Перешли карточку другу или сохрани и выложи в истории.")
                elif m.kind == "coach":  # the coach's Monday summary: opens the clients screen
                    from backend.bot.chat import app_button, kb
                    if legal.ready():
                        from backend.api.coach import current_clients
                        if not await current_clients(session, recipient):
                            continue
                        # Never send cached health/activity figures. The clients screen checks access live.
                        await bot.send_message(m.telegram_id, "📋 Твоя еженедельная сводка доступна в Nextly.",
                                               reply_markup=kb([app_button("📋 Мои клиенты", "open=coach")]))
                    else:
                        await bot.send_message(m.telegram_id, m.text, reply_markup=kb([app_button("📋 Мои клиенты", "open=coach")]))
                elif m.kind == "shoptip":  # the family-plan tip: opens the saved plan
                    from backend.bot.chat import app_button, kb
                    button = app_button("🛒 Открыть рацион", "open=plan")
                    await bot.send_message(m.telegram_id, m.text, reply_markup=kb([button]) if button else None)
                elif m.kind == "shoplist":  # a shopping list with a button per item; its message id is kept to redraw it
                    await send_shopping(bot, session, m)
                elif m.kind == "menupoll":  # the plan's dishes for the family to vote on
                    await send_poll(bot, session, m)
                elif m.kind == "group":  # a group chat: no Mini App buttons there, a link to the bot instead
                    await send_group(bot, session, m)
                elif m.kind == "report" and m.user_id:
                    await send_report(bot, session, m)
                elif m.kind == "intake" and m.user_id:
                    await send_intake(bot, session, m)
                elif m.kind == "export" and m.user_id:
                    await send_export(bot, session, m)
                elif m.kind == "plan" and m.user_id:
                    await send_plan(bot, session, m)
                elif m.kind == "alert":  # for the owner: plain text, no "open the app" button
                    await bot.send_message(m.telegram_id, m.text)
                elif m.card:
                    await send_poster(bot, m.telegram_id, m.text, m.card, keyboard())
                else:
                    await bot.send_message(m.telegram_id, m.text, reply_markup=keyboard())
            except TelegramForbiddenError:
                log.info("user %s blocked the bot", m.telegram_id)
            except Exception:
                log.warning("outbox message %s failed", m.id, exc_info=True)
            await asyncio.sleep(0.05)


async def run(bot, keyboard) -> None:
    """Every few seconds: send queued messages; once a minute: close finished duels (their results are queued too)."""
    tick = 0
    while True:
        try:
            if tick % 12 == 0:
                async with SessionLocal() as session:
                    await finish_duels(session)
                    await reward_invites(session)
                    await badge_posters(session)
                    await finish_leagues(session)
                    await finish_challenges(session)
                    await team_results(session)
                    await finish_months(session)
                    await group_posts(session)
                    await barcode_misses.weekly_report(session)
                    await weekly_summaries(session)
            await send_pending(bot, keyboard)
        except Exception as e:
            log.warning("outbox loop failed, retrying", exc_info=True)
            await alerts.report("бот: очередь сообщений", alerts.describe(e))
        tick += 1
        await asyncio.sleep(5)
