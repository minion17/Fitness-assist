"""Nex's sticker pack: made by the bot itself from the mascot's emotions (assets/stickers, 512 px), owned by the first
admin (Telegram needs a person as the owner, one who has started the bot). The bot answers a big moment with one of
them, and anyone can add the pack: https://t.me/addstickers/<name>."""
import contextlib
import hashlib
import json
import logging
from pathlib import Path

from aiogram.types import FSInputFile, InputSticker
from aiogram.exceptions import TelegramBadRequest

from backend.core import alerts

log = logging.getLogger("bot.stickers")
DIR = Path(__file__).parent / "assets" / "stickers"
STAMP = Path(__file__).resolve().parents[2] / ".sticker_pack"
EMOJI = {"happy": "😊", "celebrate": "🎉", "encouraging": "💪", "calm": "😌", "sad": "😢", "rest": "😴", "workout-done": "🏆", "eating": "😋", "thinking": "🤔"}


def title(bot_username: str) -> str:
    return f"Некс из Nextly · @{bot_username}"[:64]
_ids: dict[str, str] = {}  # emotion -> file_id, once the pack is known
_name = ""


def name(bot_username: str) -> str:
    return f"nextly_by_{bot_username}"


def link() -> str:
    return f"https://t.me/addstickers/{_name}" if _name else ""


def artwork(emotion: str, emoji: str) -> InputSticker:
    video = DIR / f"{emotion}.webm"
    return InputSticker(sticker=FSInputFile(video if video.exists() else DIR / f"{emotion}.png"),
                        format="video" if video.exists() else "static", emoji_list=[emoji])


async def upgrade(bot, pack, set_name: str, owner: int, created: bool = False):
    """Replace each changed video in place; keep old usable stickers if Telegram refuses an update."""
    try:
        hashes = json.loads(STAMP.read_text())
        if not isinstance(hashes, dict):
            hashes = {}
    except (OSError, ValueError):
        hashes = {}
    previous_hashes = hashes.copy()
    changed = False
    by_emoji = {s.emoji: s for s in pack.stickers}
    for emotion, emoji in EMOJI.items():
        video = DIR / f"{emotion}.webm"
        if not video.exists():
            continue
        digest = hashlib.sha256(video.read_bytes()).hexdigest()
        key = f"{set_name}:{emotion}"
        current = by_emoji.get(emoji)
        if created and current and current.is_video:
            hashes[key] = digest
            continue
        if current and current.is_video and hashes.get(key) == digest:
            continue
        try:
            if current:
                await bot.replace_sticker_in_set(user_id=owner, name=set_name, old_sticker=current.file_id,
                                                sticker=artwork(emotion, emoji))
            else:
                await bot.add_sticker_to_set(user_id=owner, name=set_name, sticker=artwork(emotion, emoji))
            hashes[key] = digest
            changed = True
            log.info("sticker %s updated in the pack", emotion)
        except Exception:
            log.warning("could not update Nex sticker %s; keeping the existing one", emotion, exc_info=True)
    if changed:
        pack = await bot.get_sticker_set(set_name)  # replacement returns True, not the new file_id
    if hashes != previous_hashes:
        with contextlib.suppress(OSError):
            STAMP.write_text(json.dumps(hashes))
    return pack


async def ensure(bot) -> None:
    """Find the pack or create it; remember the stickers' file ids. Never stops the bot."""
    global _name
    try:
        me = await bot.get_me()
        set_name = name(me.username)
        created = False
        try:
            pack = await bot.get_sticker_set(set_name)
        except TelegramBadRequest as error:
            if "STICKERSET_INVALID" not in str(error).upper():
                raise
            owners = alerts.admin_ids()
            if not owners:
                log.info("no ADMIN_IDS: the sticker pack waits for an owner")
                return
            stickers = [artwork(e, emoji) for e, emoji in EMOJI.items()]
            await bot.create_new_sticker_set(user_id=owners[0], name=set_name, title=title(me.username), stickers=stickers)
            pack = await bot.get_sticker_set(set_name)
            log.info("sticker pack %s created", set_name)
            created = True
        if pack.title != title(me.username):
            await bot.set_sticker_set_title(set_name, title(me.username))
        owners = alerts.admin_ids()
        if owners:
            pack = await upgrade(bot, pack, set_name, owners[0], created)
        else:
            log.warning("ADMIN_IDS is empty: the sticker pack stays as it is, only its owner can change it")
        by_emoji = {e: k for k, e in EMOJI.items()}
        _ids.update({by_emoji[s.emoji]: s.file_id for s in pack.stickers if s.emoji in by_emoji})
        _name = set_name
        log.info("sticker pack %s ready: %d of %d are video", set_name, sum(s.is_video for s in pack.stickers), len(pack.stickers))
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
