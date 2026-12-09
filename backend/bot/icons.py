"""Buttons that look like the app: no stock emoji, our own line icons in the brand colour, colour only where it means
something.

- `polish` runs on every request the bot makes (a session middleware): a known emoji at the start of a button's label
  («🍽 Что поесть?») is taken off and, when the icon pack is live, becomes the button's custom-emoji icon.
- The pack is made by the bot itself (assets/icons, 100 px, drawn by `draw`), owned by the first admin, like Nex's
  stickers. Telegram shows these icons in private chats only when the bot's owner has Telegram Premium (or the bot
  bought a Fragment username), so at startup the bot tries one button on the owner's chat: if Telegram refuses it,
  the buttons stay text-only.
"""
import logging
from pathlib import Path

from aiogram.client.session.middlewares.base import BaseRequestMiddleware
from aiogram.types import FSInputFile, InlineKeyboardButton, InlineKeyboardMarkup, InputSticker, KeyboardButton, ReplyKeyboardMarkup

from backend.core import alerts

log = logging.getLogger("bot.icons")
DIR = Path(__file__).parent / "assets" / "icons"
LIME = (200, 241, 105, 255)

# a label's leading emoji -> our icon (the emoji also names it in the pack)
ICON = {"🍽": "food", "💧": "water", "💪": "workout", "🏋": "workout", "📊": "today", "🍳": "breakfast", "🥗": "lunch",
        "🍝": "dinner", "🍎": "snack", "↩": "undo", "✓": "check", "👥": "friends", "🛒": "cart", "📋": "list", "↻": "repeat",
        "📱": "app", "✋": "hand"}
PACK_EMOJI = {"food": "🍽", "water": "💧", "workout": "💪", "today": "📊", "breakfast": "🍳", "lunch": "🥗", "dinner": "🍝",
              "snack": "🍎", "undo": "↩️", "check": "✅", "friends": "👥", "cart": "🛒", "list": "📋", "repeat": "🔁",
              "app": "📱"}
_ids: dict[str, str] = {}  # icon -> custom emoji id, once the pack is live and allowed


def strip(text: str) -> tuple[str, str | None]:
    """«🍽 Что поесть?» -> («Что поесть?», "food"); text without a known emoji stays as it is."""
    head = text.lstrip()
    for emoji, icon in ICON.items():
        if head.startswith(emoji):
            rest = head[len(emoji):].lstrip("️ ").lstrip()
            return (rest or head), icon
    return text, None


def dress(button) -> None:
    text, icon = strip(button.text)
    if icon and text != button.text:
        button.text = text
        if icon in _ids and not button.icon_custom_emoji_id:
            button.icon_custom_emoji_id = _ids[icon]


class Polish(BaseRequestMiddleware):
    async def __call__(self, make_request, bot, method):
        markup = getattr(method, "reply_markup", None)
        if isinstance(markup, InlineKeyboardMarkup):
            for row in markup.inline_keyboard:
                for b in row:
                    if isinstance(b, InlineKeyboardButton):
                        dress(b)
        elif isinstance(markup, ReplyKeyboardMarkup):
            for row in markup.keyboard:
                for b in row:
                    if isinstance(b, KeyboardButton):
                        dress(b)
        return await make_request(bot, method)


def draw() -> None:
    """The icons, thin lime lines on transparent, drawn 4× and scaled to Telegram's 100 px."""
    from PIL import Image, ImageDraw

    S, w = 400, 30
    def canvas():
        im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        return im, ImageDraw.Draw(im)

    def save(name, im):
        im.resize((100, 100), Image.LANCZOS).save(DIR / f"{name}.png", optimize=True)

    im, d = canvas()  # food: a bowl with steam
    d.arc((60, 60, 340, 340), 0, 180, fill=LIME, width=w); d.line((60, 200, 340, 200), fill=LIME, width=w)
    for x in (160, 240):
        d.arc((x - 30, 70, x + 30, 130), 90, 270, fill=LIME, width=w - 6); d.arc((x - 30, 10, x + 30, 70), 270, 90, fill=LIME, width=w - 6)
    save("food", im)
    im, d = canvas()  # water: a drop
    d.line((200, 40, 110, 210), fill=LIME, width=w); d.line((200, 40, 290, 210), fill=LIME, width=w)
    d.arc((100, 150, 300, 350), -30, 210, fill=LIME, width=w)
    save("water", im)
    im, d = canvas()  # workout: a dumbbell
    for x0 in (70, 270):
        d.rounded_rectangle((x0, 110, x0 + 60, 290), radius=22, outline=LIME, width=w)
    d.line((130, 200, 270, 200), fill=LIME, width=w); d.line((20, 170, 20, 230), fill=LIME, width=w); d.line((380, 170, 380, 230), fill=LIME, width=w)
    save("workout", im)
    im, d = canvas()  # today: the calorie ring, three quarters full
    d.ellipse((60, 60, 340, 340), outline=(200, 241, 105, 90), width=w); d.arc((60, 60, 340, 340), 270, 540, fill=LIME, width=w)
    save("today", im)
    im, d = canvas()  # breakfast: the sun
    d.ellipse((130, 130, 270, 270), outline=LIME, width=w)
    import math
    for k in range(8):
        a = math.radians(k * 45)
        d.line((200 + 110 * math.cos(a), 200 + 110 * math.sin(a), 200 + 170 * math.cos(a), 200 + 170 * math.sin(a)), fill=LIME, width=w - 4)
    save("breakfast", im)
    im, d = canvas()  # lunch: a plate with a fork
    d.ellipse((110, 90, 330, 310), outline=LIME, width=w); d.line((60, 90, 60, 320), fill=LIME, width=w - 4)
    d.line((40, 90, 40, 160), fill=LIME, width=w - 10); d.line((80, 90, 80, 160), fill=LIME, width=w - 10)
    save("lunch", im)
    im, d = canvas()  # dinner: the moon
    d.ellipse((60, 60, 340, 340), fill=LIME); d.ellipse((150, 20, 400, 270), fill=(0, 0, 0, 0))  # a solid crescent
    save("dinner", im)
    im, d = canvas()  # snack: an apple
    d.ellipse((80, 110, 320, 350), outline=LIME, width=w); d.line((200, 110, 220, 40), fill=LIME, width=w - 6)
    d.arc((210, 30, 300, 110), 180, 300, fill=LIME, width=w - 8)
    save("snack", im)
    im, d = canvas()  # undo: a curved arrow back
    d.arc((90, 90, 330, 330), 200, 470, fill=LIME, width=w); d.polygon([(40, 175), (150, 175), (95, 255)], fill=LIME)
    save("undo", im)
    im, d = canvas()  # check
    d.line((80, 210, 170, 300), fill=LIME, width=w + 6); d.line((170, 300, 330, 110), fill=LIME, width=w + 6)
    save("check", im)
    im, d = canvas()  # friends: two heads
    for cx in (140, 260):
        d.ellipse((cx - 50, 80, cx + 50, 180), outline=LIME, width=w - 4); d.arc((cx - 90, 210, cx + 90, 390), 180, 360, fill=LIME, width=w - 4)
    save("friends", im)
    im, d = canvas()  # cart
    d.line((40, 80, 100, 80), fill=LIME, width=w); d.line((100, 80, 140, 260), fill=LIME, width=w); d.line((140, 260, 320, 260), fill=LIME, width=w)
    d.line((110, 130, 350, 130), fill=LIME, width=w); d.line((350, 130, 320, 260), fill=LIME, width=w)
    for x in (160, 300):
        d.ellipse((x - 22, 300, x + 22, 344), outline=LIME, width=w - 10)
    save("cart", im)
    im, d = canvas()  # list
    for y in (100, 200, 300):
        d.ellipse((60, y - 18, 96, y + 18), fill=LIME); d.line((140, y, 340, y), fill=LIME, width=w)
    save("list", im)
    im, d = canvas()  # repeat
    d.arc((80, 80, 320, 320), 40, 320, fill=LIME, width=w); d.polygon([(250, 95), (360, 95), (305, 175)], fill=LIME)
    save("repeat", im)
    im, d = canvas()  # app: Nex's visor, as on the avatar
    d.rounded_rectangle((40, 110, 360, 290), radius=90, fill=LIME)
    for x in (140, 260):
        d.arc((x - 40, 170, x + 40, 250), 200, 340, fill=(14, 16, 18, 255), width=w - 6)
    save("app", im)


async def ensure(bot) -> None:
    """Find or make the icon pack, then check that Telegram lets this bot show it. Never stops the bot."""
    try:
        owners = alerts.admin_ids()
        me = await bot.get_me()
        name = f"nexicons_by_{me.username}"
        try:
            pack = await bot.get_sticker_set(name)
        except Exception:
            if not owners:
                return
            stickers = [InputSticker(sticker=FSInputFile(DIR / f"{k}.png"), format="static", emoji_list=[e]) for k, e in PACK_EMOJI.items()]
            await bot.create_new_sticker_set(user_id=owners[0], name=name, title="Nextly — иконки", stickers=stickers,
                                             sticker_type="custom_emoji")
            pack = await bot.get_sticker_set(name)
        by_emoji = {e: k for k, e in PACK_EMOJI.items()}
        ids = {by_emoji[s.emoji]: s.custom_emoji_id for s in pack.stickers if s.emoji in by_emoji and s.custom_emoji_id}
        if not owners:
            return
        probe = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="Иконки Nextly", callback_data="noop",
                                                                            icon_custom_emoji_id=ids.get("app"))]])
        sent = await bot.send_message(owners[0], "Проверяю иконки кнопок…", reply_markup=probe, disable_notification=True)
        await bot.delete_message(owners[0], sent.message_id)
        _ids.update(ids)
        log.info("button icons on (%d)", len(ids))
    except Exception as e:
        log.info("button icons off, text buttons only: %s", e)


if __name__ == "__main__":  # python -m backend.bot.icons: redraw assets/icons
    DIR.mkdir(exist_ok=True)
    draw()
