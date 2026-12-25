"""The bot's statistics and reminder posters, in the designers' workout poster's look (cards.workout): dark, one colour per subject,
the person's numbers on the left, a 3D scene with Nex on the right (rendered by design/nex-3d-v3/posters.py)."""
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

from backend.bot.cards import H, K, LINE, PANEL, W, Card, _icon, _italic, check, num, plural_days

SCENES = Path(__file__).parent / "assets" / "posters"
COLORS = {"list": "#ffc83d", "food": "#b4e636", "night": "#a78bff", "pills": "#3fe8a8", "stats": "#4fb2ff", "fire": "#ff7a3a"}
TEXT, SOFT, GREY, TILE, OFF = "#f2f3f5", "#d8dbe2", "#a3a9b7", "#171923", "#2b2e3b"
L, R = 44, 664  # the numbers' column; the scene starts right after it
NAMES = ("Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс")


@lru_cache(maxsize=6)
def _scene(name: str) -> Image.Image:
    im = Image.open(SCENES / f"{name}.jpg").convert("RGBA")
    im = im.resize((round(im.width * H * K / im.height), H * K), Image.LANCZOS)
    ramp = Image.linear_gradient("L").rotate(90).resize((120 * K, im.height)).point(lambda v: round(255 * (v / 255) ** .7))  # the wall melts into the card's background
    mask = Image.new("L", im.size, 255)
    mask.paste(ramp, (0, 0))
    im.putalpha(mask)
    return im


def _pic(c: Card, kind: str, cx: int, cy: int, s: int, color: str = TEXT) -> None:
    """Line icons, `s` px: the workout poster's own ones and a few more."""
    d, w, k = c.d, max(2, round(s / 11)) * K, K
    box = lambda x0, y0, x1, y1: [(cx + x0 * s) * k, (cy + y0 * s) * k, (cx + x1 * s) * k, (cy + y1 * s) * k]  # noqa: E731
    if kind == "drop":
        d.line([v for x, y in ((-.27, .02), (0, -.46), (.27, .02)) for v in ((cx + x * s) * k, (cy + y * s) * k)], fill=color, width=w, joint="curve")
        d.arc(box(-.32, -.18, .32, .46), -28, 208, fill=color, width=w)
    elif kind == "moon":
        layer = Image.new("L", (2 * s * k, 2 * s * k), 0)
        m, q = ImageDraw.Draw(layer), s * k
        m.ellipse([q * .58, q * .58, q * 1.42, q * 1.42], fill=255)
        m.ellipse([q * .82, q * .46, q * 1.54, q * 1.18], fill=0)
        c.img.paste(Image.new("RGB", layer.size, color), (round((cx - s) * k), round((cy - s) * k)), layer)
    elif kind == "pill":
        layer = Image.new("L", (2 * s * k, 2 * s * k), 0)
        m, q = ImageDraw.Draw(layer), s * k
        m.rounded_rectangle([q * .55, q * .8, q * 1.45, q * 1.2], radius=q * .2, outline=255, width=w)
        m.rounded_rectangle([q * .55, q * .8, q, q * 1.2], radius=q * .2, fill=255)
        layer = layer.rotate(45, resample=Image.BICUBIC)
        c.img.paste(Image.new("RGB", layer.size, color), (round((cx - s) * k), round((cy - s) * k)), layer)
    elif kind == "check":
        d.rounded_rectangle(box(-.4, -.4, .4, .4), radius=s * .14 * k, outline=color, width=w)
        d.line([v for x, y in ((-.18, .02), (-.04, .16), (.2, -.14)) for v in ((cx + x * s) * k, (cy + y * s) * k)], fill=color, width=w, joint="curve")
    elif kind == "food":  # a bowl with steam
        d.arc(box(-.42, -.42, .42, .42), 0, 180, fill=color, width=w)
        d.line(box(-.44, 0, .44, 0), fill=color, width=w)
        for x in (-.14, .14):
            d.arc(box(x - .08, -.24, x + .08, -.08), 90, 270, fill=color, width=w)
            d.arc(box(x - .08, -.4, x + .08, -.24), 270, 90, fill=color, width=w)
    elif kind == "scale":
        d.rounded_rectangle(box(-.4, -.4, .4, .4), radius=s * .14 * k, outline=color, width=w)
        d.arc(box(-.22, -.24, .22, .2), 180, 360, fill=color, width=w)
        d.line(box(0, -.03, .08, -.17), fill=color, width=w)
    else:
        _icon(c, kind, cx, cy, s, color)


def base(scene: str, icon: str, title: str, word: str, right: str = "") -> Card:
    """Background, scene, header: an icon, a white line and a slanted coloured one."""
    c = Card("dark", COLORS[scene], glow=None)
    bg = Image.linear_gradient("L").resize((W * K, H * K))
    c.img = Image.composite(Image.new("RGB", c.img.size, "#13131d"), Image.new("RGB", c.img.size, "#0e101b"), bg)
    im = _scene(scene)
    c.img.paste(im, (W * K - im.width, 0), im)
    c.d = ImageDraw.Draw(c.img)
    c.d.ellipse([55 * K, 47 * K, 77 * K, 69 * K], fill=COLORS[scene])
    c.text((91, 40), "Nextly", 27, TEXT, 700)
    if right:
        c.text((1150, 42), right, 25, SOFT, 600, anchor="ra")
    c.rect((55, 134, 155, 236), 18, LINE)
    c.rect((57, 136, 153, 234), 17, TILE)
    _pic(c, icon, 105, 185, 54)
    c.text((183, 178), title, _fit(c, title, 54, 500, 800), "#ffffff", 800, anchor="ls")
    _italic(c, (183, 178), word, _fit(c, word, 56, 480, 800), COLORS[scene])
    c.d = ImageDraw.Draw(c.img)
    return c


def _fit(c: Card, s: str, size: int, width: float, weight: int) -> int:
    while c.width(s, size, weight) > width and size > 16:
        size -= 1
    return size


def _cut(c: Card, s: str, size: int, width: float, weight: int) -> str:
    if c.width(s, size, weight) <= width:
        return s
    while len(s) > 1 and c.width(s + "…", size, weight) > width:
        s = s[:-1].rstrip()
    return s + "…"


def panel(c: Card, y0: int, y1: int, r: int = 22) -> None:
    c.rect((L, y0, R, y1), r, LINE)
    c.rect((L + 1, y0 + 1, R - 1, y1 - 1), r - 1, PANEL)


def glow_bar(c: Card, box, frac: float, color: str) -> None:
    """A progress bar whose filled part shines, as the workout poster's segments."""
    x0, y0, x1, y1 = box
    r = (y1 - y0) // 2
    c.rect(box, r, OFF)
    if frac <= 0:
        return
    end = x0 + max(y1 - y0, (x1 - x0) * min(1, frac))
    pad = 24
    layer = Image.new("RGBA", (round((x1 - x0 + 2 * pad) * K), round((y1 - y0 + 2 * pad) * K)), (0, 0, 0, 0))
    ImageDraw.Draw(layer).rounded_rectangle([pad * K, pad * K, (pad + end - x0) * K, (pad + y1 - y0) * K], radius=r * K, fill=color + "90")
    layer = layer.filter(ImageFilter.GaussianBlur(8 * K))
    c.img.paste(layer, (round((x0 - pad) * K), round((y0 - pad) * K)), layer)
    c.rect((x0, y0, end, y1), r, color)


def tiles(c: Card, items: list[tuple[str, str, str]], y: int, h: int = 84, color: str = TEXT) -> None:
    """(icon, value, label), three in a row."""
    gap = 12
    w = (R - L - 2 * gap) / 3
    for i, (icon, value, label) in enumerate(items[:6]):
        x, top = L + (i % 3) * (w + gap), y + (i // 3) * (h + gap)
        c.rect((x, top, x + w, top + h), 17, LINE)
        c.rect((x + 1, top + 1, x + w - 1, top + h - 1), 16, TILE)
        _pic(c, icon, round(x + 34), round(top + h / 2), 34, color)
        size = _fit(c, value, 25, w - 76, 800)
        c.text((x + 64, top + h / 2 - 1), value, size, "#ffffff", 800, anchor="ls")
        c.text((x + 64, top + h / 2 + 24), _cut(c, label, 17, w - 74, 500), 17, GREY, 500, anchor="ls")


def today(title: str, word: str, eaten: float, goal: float, macros: list[tuple[str, float, float]], items: list[tuple[str, str, str]], date: str) -> bytes:
    """The day so far: calories, macros, and water, workout, sleep, habits, supplements as tiles."""
    c, color = base("food", "food", title, word, date), COLORS["food"]
    over = goal and eaten > goal * 1.1
    panel(c, 268, 498)
    c.text((70, 334), num(eaten), 56, "#ffffff", 800, anchor="ls")
    c.text((70 + c.width(num(eaten), 56, 800) + 14, 334), f"из {num(goal)} ккал", 26, GREY, 600, anchor="ls")
    if goal:
        c.text((638, 334), f"{round(eaten / goal * 100)}%", 34, COLORS["fire"] if over else color, 800, anchor="rs")
    glow_bar(c, (70, 356, 638, 380), eaten / goal if goal else 0, COLORS["fire"] if over else color)
    for i, ((label, v, g), tone) in enumerate(zip(macros, ("#6fc0ff", "#ffc56b", "#b79cff"))):
        x = 70 + i * 196
        c.text((x, 427), label, 20, GREY, 600, anchor="ls")
        c.text((x, 458), f"{num(v)} / {num(g)} г", 23, TEXT, 700, anchor="ls")
        c.bar((x, 472, x + 172, 480), v / g if g else 0, tone, OFF)
    tiles(c, items, 514, 88)
    return c.jpg()


def todo(title: str, word: str, rows: list[tuple[str, str, str, float]], more: int = 0, right: str = "Напоминание", scene: str = "list", icon: str = "check") -> bytes:
    """What is left today. rows: (icon, label, value, share done), five at most."""
    c, color = base(scene, icon, title, word, right), COLORS[scene]
    rows, more = rows[:5], more + max(0, len(rows) - 5)
    h, gap = 78, 10
    y = 268 if len(rows) + bool(more) > 4 else 284
    for kind, label, value, share in rows:
        panel(c, y, y + h, 18)
        _pic(c, kind, 88, y + h // 2, 38, color)
        if not value:  # nothing to measure: just the name
            c.text((130, y + h / 2 + 10), _cut(c, label, 28, 500, 700), 28, TEXT, 700, anchor="ls")
            y += h + gap
            continue
        size = _fit(c, label, 27, 300, 700)
        c.text((130, y + 37), _cut(c, label, size, 300, 700), size, TEXT, 700, anchor="ls")
        room = 508 - c.width(label, size, 700) - 24
        c.text((638, y + 37), _cut(c, value, 22, room, 600), 22, SOFT, 600, anchor="rs")
        c.bar((130, y + 53, 638, y + 63), share, color, OFF)
        y += h + gap
    if more:
        c.text((L + 8, y + 24), f"и ещё {more}", 22, GREY, 600, anchor="ls")
    return c.jpg()


def done() -> bytes:
    """Everything on the list is ticked."""
    c = base("stats", "check", "Готово,", "всё сделано!")
    panel(c, 300, 480)
    check(c, 130, 390, 44, COLORS["stats"])
    c.text((204, 384), "Список закрыт", 38, "#ffffff", 800, anchor="ls")
    c.text((204, 424), "Отличный темп, так держать", 25, GREY, 600, anchor="ls")
    return c.jpg()


def period(title: str, word: str, days: list[dict], items: list[tuple[str, str, str]], right: str = "") -> bytes:
    """Week or month: a bar of calories a day against that day's norm, and six numbers. days: {date, kcal, goal}, oldest first."""
    from datetime import date

    c, color = base("stats", "bars", title, word, right), COLORS["stats"]
    panel(c, 268, 498)
    logged = [d for d in days if d["kcal"] > 0]
    ok = lambda d: d.get("goal") and abs(d["kcal"] - d["goal"]) <= .1 * d["goal"]  # noqa: E731
    c.text((70, 314), "Калории по дням", 24, TEXT, 600, anchor="ls")
    if logged:
        c.text((638, 314), f"в норме {sum(bool(ok(d)) for d in logged)} из {len(logged)}", 22, color, 700, anchor="rs")
    else:
        c.text((638, 314), "записей пока нет", 22, GREY, 600, anchor="rs")
    x0, x1, y0, y1 = 70, 638, 334, 462
    top = max([d["kcal"] for d in days] + [d.get("goal") or 0 for d in days] + [1]) * 1.05
    step = (x1 - x0) / max(7, len(days))
    w = step * (.72 if len(days) <= 7 else .66)
    for i, d in enumerate(days):
        x = x0 + i * step + (step - w) / 2
        r = min(10, w / 2)
        c.rect((x, y0, x + w, y1), r, OFF)
        if d["kcal"] > 0:
            hh = max(2 * r, (y1 - y0) * min(1, d["kcal"] / top))
            c.rect((x, y1 - hh, x + w, y1), r, color if ok(d) else "#7d8394")
        if d.get("goal"):
            gy = y1 - (y1 - y0) * d["goal"] / top
            c.d.line([(x - 2) * K, gy * K, (x + w + 2) * K, gy * K], fill="#ffffff", width=2 * K)
        on = date.fromisoformat(d["date"])
        if len(days) <= 7 or on.day == 1 or on.day % 5 == 0:
            c.text((x + w / 2, 485), NAMES[on.weekday()] if len(days) <= 7 else str(on.day), 17, GREY, 600, anchor="ms")
    tiles(c, items, 514, 88)
    return c.jpg()


def sleep(nights: list[tuple]) -> bytes:
    """The last nights. nights: (day, band 1–4 or None), today last."""
    c, color = base("night", "moon", "Как тебе", "спалось?", "Сон"), COLORS["night"]
    known = [b for _, b in nights if b]
    panel(c, 284, 590)
    c.text((70, 332), "Последние ночи", 26, TEXT, 600, anchor="ls")
    c.text((638, 332), f"{sum(b >= 3 for b in known)} из {len(known)} по 7+ часов" if known else "пока без записей", 22, color, 700, anchor="rs")
    x0, x1, y0, y1 = 104, 638, 362, 540
    for band, label in ((1, "<6"), (2, "6–7"), (3, "7–8"), (4, "8+")):
        gy = y1 - (y1 - y0) * band / 4
        c.d.line([x0 * K, gy * K, x1 * K, gy * K], fill="#262937", width=2 * K)
        c.text((62, gy + 6), label, 16, GREY, 600, anchor="ls")
    step = (x1 - x0) / len(nights)
    w = step * .6
    for i, (day, band) in enumerate(nights):
        x, last = x0 + i * step + (step - w) / 2, i == len(nights) - 1
        if band:
            c.rect((x, y1 - (y1 - y0) * band / 4, x + w, y1), 12, color if band >= 3 else "#5d5688")
        elif last:  # tonight's answer is still missing
            c.rect((x, y0 + 2, x + w, y1), 12, color)
            c.rect((x + 2, y0 + 4, x + w - 2, y1 - 2), 10, PANEL)
            c.text((x + w / 2, (y0 + y1) / 2), "?", 34, color, 800, anchor="mm")
        else:
            c.d.ellipse([(x + w / 2 - 4) * K, (y1 - 14) * K, (x + w / 2 + 4) * K, (y1 - 6) * K], fill="#4a4e5d")
        c.text((x + w / 2, 572), NAMES[day.weekday()], 19, TEXT if last else GREY, 700 if last else 600, anchor="ms")
    c.text((L + 8, 636), "Светлые столбики: 7 часов и больше", 21, GREY, 600, anchor="ls")
    return c.jpg()


def supplements(slots: list[tuple[str, int, int]]) -> bytes:
    """Today's intakes by the time of the day, without names: a phone shows the picture in a notification. slots: (label, done, all)."""
    rows = [("pill", label, f"{d} из {n}", d / n) for label, d, n in slots]
    return todo("Время", "добавок", rows, right="Напоминание", scene="pills", icon="pill")


def streak(days: int, week: list[bool], best: int, today_done: bool) -> bytes:
    """week: the last 7 days oldest first, today last."""
    from backend.core import clock

    c, color = base("fire", "flame", "Серия", "дней подряд", "Серия"), COLORS["fire"]
    c.text((L + 6, 440), str(days), 170, "#ffffff", 800, anchor="ls")
    x = L + 6 + c.width(str(days), 170, 800) + 24
    c.text((x, 396), plural_days(days), 40, TEXT, 700, anchor="ls")
    c.text((x, 438), f"рекорд {best}", 26, GREY, 600, anchor="ls")
    panel(c, 482, 620)
    now = clock.today().weekday()
    step = (R - L - 40) / 7
    for i, on in enumerate(week[-7:]):
        cx, last = L + 20 + step * (i + .5), i == 6
        if on:
            check(c, round(cx), 534, 24, color)
        else:
            c.d.ellipse([(cx - 24) * K, 510 * K, (cx + 24) * K, 558 * K], outline=color if last else "#4a4e5d", width=4 * K)
        c.text((cx, 598), NAMES[(now - 6 + i) % 7], 20, TEXT if last else GREY, 700 if last else 600, anchor="ms")
    c.text((L + 8, 664), "Сегодня уже засчитан" if today_done else "Сегодня хватит одной записи", 23, SOFT, 600, anchor="ls")
    return c.jpg()
