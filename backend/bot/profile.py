"""Bot's own profile: display name, avatar, description (shown in an empty chat) and short description (the "about" line).

Applied by the bot on startup, but only when something here changed: Telegram keeps every uploaded photo,
so re-uploading on each start would pile them up. Edit the texts or assets/avatar.jpg and restart the bot.
"""
import hashlib
import logging
from pathlib import Path

from aiogram.types import FSInputFile, InputProfilePhotoAnimated, InputProfilePhotoStatic

log = logging.getLogger("bot.profile")

AVATAR = Path(__file__).parent / "assets" / "avatar.jpg"
# optional: Nex blinking. Telegram wants MPEG4, square, 160–1280 px, at most 10 s and 2 MB; avatar.jpg stays the still frame
AVATAR_VIDEO = Path(__file__).parent / "assets" / "avatar.mp4"
STAMP = Path(__file__).resolve().parents[2] / ".bot_profile"  # in the project root, git-ignored

NAME = "Nextly"
SHORT_DESCRIPTION = "Я Некс — считаю калории по фото и тексту, веду тренировки и напоминаю про воду. Всё прямо в Telegram."

# In the mascot's voice: the first thing a new person reads, under the picture of Nex (set in BotFather, assets/description.png).
DESCRIPTION = """Привет, я Некс 👋 Помогу питаться и тренироваться без таблиц и бумажек.

🍽 Напиши «гречка 150 г» или пришли фото тарелки — посчитаю КБЖУ
🥗 Соберу рацион на неделю под твою цель и бюджет, со списком покупок
💪 Подберу программу под уровень и инвентарь, засеку отдых
💧 Напомню про воду, а серия дней не даст слиться
👥 Позови друзей — посоревнуемся в рейтинге недели

Жми «Старт», анкета на две минуты."""


def fingerprint() -> str:
    h = hashlib.sha256(AVATAR.read_bytes())
    if AVATAR_VIDEO.exists():
        h.update(AVATAR_VIDEO.read_bytes())
    h.update(NAME.encode())
    h.update(DESCRIPTION.encode())
    h.update(SHORT_DESCRIPTION.encode())
    return h.hexdigest()


async def sync(bot) -> None:
    """Push the profile to Telegram if it changed since the last successful push. Never stops the bot."""
    fp = f"{bot.id}:{fingerprint()}"  # per bot: after the move to a new bot it is pushed again
    try:
        if STAMP.exists() and STAMP.read_text().strip() == fp:
            return
        await bot.set_my_name(name=NAME)
        await bot.set_my_description(description=DESCRIPTION)
        await bot.set_my_short_description(short_description=SHORT_DESCRIPTION)
        photo = (InputProfilePhotoAnimated(animation=FSInputFile(AVATAR_VIDEO), main_frame_timestamp=4.5) if AVATAR_VIDEO.exists()
                 else InputProfilePhotoStatic(photo=FSInputFile(AVATAR)))
        await bot.set_my_profile_photo(photo=photo)
        STAMP.write_text(fp)
        log.info("Профиль бота обновлён: аватар и описание")
    except Exception:
        log.warning("Не удалось обновить профиль бота — попробую при следующем запуске", exc_info=True)
