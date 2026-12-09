"""Small touches for the bot chat: message effects, reactions and «Некс печатает…» while AI thinks.

Every call here is best-effort: a missing permission, an old client or a test double must never break the answer itself."""
import asyncio
import contextlib
import logging

from aiogram.types import ReactionTypeEmoji

log = logging.getLogger("bot.effects")

# Telegram's message effects (private chats only); an unknown id makes the send fail, so send() retries without it
EFFECTS = {"party": "5046509860389126442", "fire": "5104841245755180586", "like": "5107584321108051014",
           "heart": "5159385139981059251"}


async def send(method, *args, effect: str | None = None, **kw):
    """bot.send_message / send_photo / send_sticker with a celebration effect on top, if the chat allows it."""
    if effect in EFFECTS:
        try:
            return await method(*args, message_effect_id=EFFECTS[effect], **kw)
        except Exception as e:
            log.info("effect %s not shown: %s", effect, e)
    return await method(*args, **kw)


async def react(message, emoji: str) -> bool:
    """A reaction on the user's own message instead of a reply: «+250» gets 👌, not one more line in the chat."""
    try:
        await message.react([ReactionTypeEmoji(emoji=emoji)])
        return True
    except Exception:
        return False


@contextlib.asynccontextmanager
async def typing(bot, chat_id: int, action: str = "typing"):
    """«Некс печатает…» in the chat header while the block runs (Telegram shows it ~5 s, so it is repeated)."""
    async def loop():
        while True:
            try:
                await bot.send_chat_action(chat_id, action)
            except Exception:
                return
            await asyncio.sleep(4)

    task = asyncio.create_task(loop())
    try:
        yield
    finally:
        task.cancel()
