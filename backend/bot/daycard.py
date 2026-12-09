"""The day card: one pinned message at the top of the bot chat with today's calories, water and workout.

The bot edits it after every entry made in the chat and, every few minutes, after entries made in the app — so short
answers can be a reaction instead of one more message. One card per chat, pinned once and edited ever after (a new pin
each day would add a «закрепил сообщение» line daily). Only when the user keeps the chat tidy (reminder_settings.tidy)."""
import asyncio
import hashlib
import logging

from sqlalchemy import select

from backend.api.daily import local_start, water_goal
from backend.api.stats import today_targets
from backend.core import clock
from backend.database.db import SessionLocal
from backend.database.models import DayCard, Profile, ReminderSettings, User, WaterIntake

log = logging.getLogger("bot.daycard")
EVERY = 300  # s between passes that catch up with entries made in the app


async def text_for(session, user: User, profile: Profile) -> str:
    from backend.bot.chat import liters, n, today_text
    from backend.bot.reminders import eaten_today

    body, _ = await today_text(session, user, profile)
    _, t = await eaten_today(session, user, local_start(clock.today()))
    goal = await today_targets(session, user, profile)
    ml = await session.scalar(select(WaterIntake.ml).where(WaterIntake.user_id == user.id, WaterIntake.day == clock.today())) or 0
    from backend.bot.chat import day_bar

    # the first line is what Telegram shows in the pinned bar; below it only what the first line doesn't say
    head = f"📌 {n(t['kcal'])} / {n(goal['calories'])} ккал · 💧 {liters(ml)} / {liters(water_goal(profile))} л · {clock.today():%d.%m}"
    rest = [line for line in body.split("\n")[1:] if line and not line.startswith(("🍽", "💧"))]  # macros, missing meals, workout
    return "\n".join([head, "", day_bar(t["kcal"], goal["calories"]), *rest, "", "<i>Некс обновляет эту карточку сам</i>"])


async def refresh(bot, chat_id: int, create: bool = False) -> bool:
    """Bring the card up to date (and send + pin it when `create` and there is none). True when a card is live."""
    try:
        async with SessionLocal() as session:
            user = await session.scalar(select(User).where(User.telegram_id == chat_id))
            profile = user and await session.get(Profile, user.id)
            cfg = user and await session.get(ReminderSettings, user.id)
            if not profile or (cfg and not cfg.tidy):
                return False
            card = await session.get(DayCard, chat_id)
            if not card and not create:
                return False
            text = await text_for(session, user, profile)
            digest = hashlib.sha256(text.encode()).hexdigest()
            if card and card.text_hash == digest:
                return True
            from backend.bot.chat import app_button, kb
            markup = kb([app_button("Открыть дневник", "open=food")])
            if card:
                try:
                    await bot.edit_message_text(text, chat_id=chat_id, message_id=card.message_id, parse_mode="HTML", reply_markup=markup)
                    card.text_hash = digest
                    await session.commit()
                    return True
                except Exception as e:
                    if "not modified" in str(e):
                        card.text_hash = digest
                        await session.commit()
                        return True
                    await session.delete(card)  # deleted by the user: send a new one if asked to
                    await session.commit()
                    if not create:
                        return False
            sent = await bot.send_message(chat_id, text, parse_mode="HTML", reply_markup=markup, disable_notification=True)
            try:
                await bot.pin_chat_message(chat_id, sent.message_id, disable_notification=True)
            except Exception:
                log.info("day card not pinned for %s", chat_id)
            session.add(DayCard(chat_id=chat_id, message_id=sent.message_id, text_hash=digest))
            await session.commit()
            return True
    except Exception:
        log.debug("day card for %s not refreshed", chat_id, exc_info=True)
        return False


async def forever(bot) -> None:
    while True:
        await asyncio.sleep(EVERY)
        try:
            async with SessionLocal() as session:
                chats = list(await session.scalars(select(DayCard.chat_id)))
            # shortcut: every card each pass; select only chats with new entries if this grows past a few thousand
            for chat_id in chats:
                await refresh(bot, chat_id)
                await asyncio.sleep(0.05)
        except Exception:
            log.exception("day card loop failed")
