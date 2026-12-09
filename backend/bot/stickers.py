"""Nex's sticker pack: made by the bot itself from the mascot's emotions (assets/stickers, 512 px), owned by the first
admin (Telegram needs a person as the owner, one who has started the bot). The bot answers a big moment with one of
them, and anyone can add the pack: https://t.me/addstickers/<name>."""
import contextlib
import logging
from pathlib import Path

from aiogram.types import FSInputFile, InputSticker

from backend.core import alerts

log = logging.getLogger("bot.stickers")
DIR = Path(__file__).parent / "assets" / "stickers"
EMOJI = {"happy": "😊", "celebrate": "🎉", "encouraging": "💪", "calm": "😌", "sad": "😢", "rest": "😴", "workout-done": "🏆"}
OLD = "nex_by_{}"  # the first pack's name: Telegram can't rename a pack, so it is replaced by a new one and deleted


def title(bot_username: str) -> str:
    return f"Некс из Nextly · @{bot_username}"[:64]
_ids: dict[str, str] = {}  # emotion -> file_id, once the pack is known
_name = ""


def name(bot_username: str) -> str:
    return f"nextly_by_{bot_username}"


def link() -> str:
    return f"https://t.me/addstickers/{_name}" if _name else ""


async def ensure(bot) -> None:
    """Find the pack or create it; remember the stickers' file ids. Never stops the bot."""
    global _name
    try:
        me = await bot.get_me()
        set_name = name(me.username)
        try:
            pack = await bot.get_sticker_set(set_name)
        except Exception:
            owners = alerts.admin_ids()
            if not owners:
                log.info("no ADMIN_IDS: the sticker pack waits for an owner")
                return
            stickers = [InputSticker(sticker=FSInputFile(DIR / f"{e}.png"), format="static", emoji_list=[emoji]) for e, emoji in EMOJI.items()]
            await bot.create_new_sticker_set(user_id=owners[0], name=set_name, title=title(me.username), stickers=stickers)
            pack = await bot.get_sticker_set(set_name)
            log.info("sticker pack %s created", set_name)
            with contextlib.suppress(Exception):  # there was no old pack
                await bot.delete_sticker_set(OLD.format(me.username))
        if pack.title != title(me.username):
            await bot.set_sticker_set_title(set_name, title(me.username))
        by_emoji = {e: k for k, e in EMOJI.items()}
        _ids.update({by_emoji[s.emoji]: s.file_id for s in pack.stickers if s.emoji in by_emoji})
        _name = set_name
    except Exception:
        log.warning("sticker pack not ready, the bot answers without stickers", exc_info=True)


async def send(bot, chat_id: int, emotion: str, effect: str | None = None, **kw) -> bool:
    """Nex's sticker in the chat (with a celebration effect, if given). False when there's no pack to send from."""
    from backend.bot import effects

    file_id = _ids.get(emotion)
    if not file_id:
        return False
    try:
        await effects.send(bot.send_sticker, chat_id, file_id, effect=effect, **kw)
        return True
    except Exception:
        return False
