"""Every picture the bot sends to the chat, in one look: dark, one colour per subject, the person's numbers on the left, a 3D scene
with Nex on the right (rendered by design/nex-3d-v3/posters.py). A new notification takes result(), or its own body on base()."""
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

from backend.bot.cards import H, K, LINE, PANEL, W, Card, _icon, _italic, check, num, plural_days, wrap

SCENES = Path(__file__).parent / "assets" / "posters"
BADGES = Path(__file__).resolve().parents[2] / "frontend/public/images/achievements/individual"  # the app's own badge art
COLORS = {"list": "#ffc83d", "food": "#b4e636", "night": "#a78bff", "pills": "#3fe8a8", "stats": "#4fb2ff", "fire": "#ff7a3a",
          "gym": "#ff7a3a", "award": "#ffbf3d", "news": "#b4e636"}
TEXT, SOFT, GREY, TILE, OFF = "#f2f3f5", "#d8dbe2", "#a3a9b7", "#171923", "#2b2e3b"
L, R = 44, 664  # the numbers' column; the scene starts right after it
NAMES = ("Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс")


@lru_cache(maxsize=9)
def _scene(name: str) -> Image.Image:
    im = Image.open(SCENES / f"{name}.jpg").convert("RGBA")
    im = im.resize((round(im.width * H * K / im.height), H * K), Image.LANCZOS).convert("RGB")
    # The scene's light goes on to the card's left edge and slowly dies out there: no dark half next to a bright one.
    left, melt = W * K - im.width, 340 * K
    side = im.crop((0, 0, melt // 4, im.height)).resize((1, 24), Image.BOX).resize((W * K, H * K), Image.BICUBIC)
    side = side.filter(ImageFilter.GaussianBlur(60 * K))
    dark = Image.new("L", (W, 1))
    dark.putdata([round(255 * min(1, .52 + .48 * x / (left / K + 90))) for x in range(W)])
    card = ImageChops.multiply(side, Image.merge("RGB", [dark.resize(side.size, Image.BICUBIC)] * 3))
    ramp = Image.new("L", (melt // K, 1))
    ramp.putdata([round(255 * (t := x * K / melt) * t * (3 - 2 * t)) for x in range(melt // K)])
    mask = Image.new("L", im.size, 255)
    mask.paste(ramp.resize((melt, im.height), Image.BICUBIC), (0, 0))
    card.paste(im, (left, 0), mask)
    return card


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
    c.img = _scene(scene).copy()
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
    c = base("award", "check", "Готово,", "всё сделано!")
    panel(c, 300, 480)
    check(c, 130, 390, 44, COLORS["award"])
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


def workout(done: int, planned: int, minutes: int, kcal: int, plan: str) -> bytes:
    """Workout day: the week's workouts as segments (today's outlined), the time, the burn and the day of the plan."""
    c, color = base("gym", "dumbbell", "Не забывай про", "тренировку", "Напоминание"), COLORS["gym"]
    panel(c, 268, 498)
    c.text((70, 334), "Тренировки на неделе", 27, TEXT, 600, anchor="ls")
    c.text((638, 340), f"{min(done, planned)}/{planned}", 48, "#ffffff", 800, anchor="rs")
    n, x0, x1, gap = max(1, planned), 70, 638, 11
    seg = (x1 - x0 - gap * (n - 1)) / n
    for i in range(n):
        a = x0 + i * (seg + gap)
        if i < done:
            glow_bar(c, (a, 388, a + seg, 416), 1, color)
        else:
            c.rect((a, 388, a + seg, 416), 14, color if i == done else "#5a5e6c")
            c.rect((a + 2, 390, a + seg - 2, 414), 12, PANEL)
        c.text((a + seg / 2, 460), str(i + 1), 20, SOFT, 700, anchor="ms")
    tiles(c, [("stopwatch", f"~{minutes} мин", "время"), ("flame", f"≈ {num(kcal)}", "ккал"), ("dumbbell", str(max(0, planned - done)), "осталось")], 514, 88)
    c.rect((L, 614, R, 702), 17, LINE)  # the day's name can be long: a row of its own
    c.rect((L + 1, 615, R - 1, 701), 16, TILE)
    _pic(c, "bars", L + 34, 658, 34)
    c.text((L + 64, 655), _cut(c, plan, 27, R - L - 84, 800), 27, "#ffffff", 800, anchor="ls")
    c.text((L + 64, 682), "сегодня по плану", 17, GREY, 500, anchor="ls")
    return c.jpg()


def result(scene: str, icon: str, title: str, word: str, big: str, unit: str, note: str, items: list, right: str = "Итоги", share: float | None = None) -> bytes:
    """How something ended (a duel, a league week, a challenge, a friend's week): one big number, a line about it, up to six tiles.
    share: the part of the goal reached, drawn as a bar."""
    c, color = base(scene, icon, title, word, right), COLORS[scene]
    size = _fit(c, big, 130, 590 - min(210, c.width(unit, 32, 700)), 800)
    c.text((L + 4, 408), big, size, "#ffffff", 800, anchor="ls")
    c.text((L + 4 + c.width(big, size, 800) + 20, 408), unit, 32, color, 700, anchor="ls")
    lines = wrap(c, note, 25, R - L - 8, 600)[:2]
    for i, line in enumerate(lines):
        c.text((L + 6, 458 + i * 34), line, 25, SOFT, 600, anchor="ls")
    if share is not None:
        glow_bar(c, (L + 4, 440 + 34 * len(lines) + 14, R - 4, 440 + 34 * len(lines) + 34), share, color)
    tiles(c, [tuple(i) for i in items], 540, 92)
    return c.jpg()


def badge(code: str, title: str, hint: str, xp: int, have: int, more: int = 0) -> bytes:
    """An achievement: the app's own badge art, what it is for, and how many the person has."""
    c, color = base("award", "check", "Новое", "достижение", "Награда"), COLORS["award"]
    panel(c, 268, 524)
    art = BADGES / f"{code}.png"
    if art.exists():
        im = Image.open(art).convert("RGBA")
        im = im.crop(im.getchannel("A").point(lambda v: 255 * (v > 24)).getbbox())
        k = min(220 * K / im.width, 224 * K / im.height)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        c.img.paste(im, (175 * K - im.width // 2, 396 * K - im.height // 2), im)
    else:
        check(c, 175, 396, 70, color)
    names = wrap(c, title, 36, 330, 800)[:2]
    y = 396 - (len(names) * 44 + 40) // 2 + 34
    for i, line in enumerate(names):
        c.text((306, y + i * 44), line, 36, "#ffffff", 800, anchor="ls")
    for i, line in enumerate(wrap(c, hint, 23, 330, 600)[:2]):
        c.text((306, y + len(names) * 44 - 2 + i * 30), line, 23, GREY, 600, anchor="ls")
    tiles(c, [("flame", f"+{xp} XP", "награда"), ("check", str(have), "всего наград"), *([("bars", f"+{more}", "ещё новых")] if more else [])], 540, 92)
    return c.jpg()


@lru_cache(maxsize=4)
def update(text: str) -> bytes:
    """What's new: the first line of the announcement, the other lines as a list."""
    from backend.bot.cards import NO_EMOJI

    c, color = base("news", "bars", "Новое", "в Nextly", "Обновление"), COLORS["news"]
    head, *points = [line for raw in text.splitlines() if (line := NO_EMOJI.sub("", raw).strip(" •-–—*"))] or ["Обновление"]
    if points and head.lower().rstrip(" :!.") == "новое в nextly":  # already the poster's title
        head = "Что добавили"
    y = 312
    for line in wrap(c, head, 34, R - L - 8, 800)[:2 if points else 5]:
        c.text((L + 6, y), line, 34, "#ffffff", 800, anchor="ls")
        y += 44
    y -= 14
    for point in points[:5]:
        lines = wrap(c, point, 24, 520, 600)[:2]
        h = 26 + 30 * len(lines)
        if y + h > 716:
            break
        panel(c, y, y + h, 16)
        check(c, 82, y + h // 2, 15, color)
        for i, line in enumerate(lines):
            c.text((116, y + 37 + i * 30), line, 24, TEXT, 600, anchor="ls")
        y += h + 9
    return c.jpg()


def share(name: str, streak: int, week_xp: int, workouts: int, level: int) -> bytes:
    """«Моя неделя»: the card a person forwards to friends."""
    return result("fire", "flame", name[:18], "моя неделя", str(streak), f"{plural_days(streak)} подряд", "Присоединяйся, вдвоём держать серию легче.",
                  [("bars", f"{num(week_xp)} XP", "за неделю"), ("dumbbell", str(workouts), "тренировок"), ("check", str(level), "уровень")], "Неделя в Nextly")


@lru_cache(maxsize=1)
def welcome() -> bytes:
    """The first picture a new person sees: a message and the bot's answer."""
    c, color = base("food", "food", "Напиши, что ешь,", "остальное за мной"), COLORS["food"]
    msg = "гречка 150 г, курица 120 г"
    w = c.width(msg, 25, 700) + 48
    c.rect((R - w, 268, R, 324), 26, color)
    c.text((R - w + 24, 305), msg, 25, "#0e101b", 700, anchor="ls")
    panel(c, 340, 580)
    check(c, 88, 384, 18, color)
    c.text((118, 393), "Записал в обед", 25, TEXT, 700, anchor="ls")
    c.text((70, 466), "365", 60, "#ffffff", 800, anchor="ls")
    c.text((70 + c.width("365", 60, 800) + 14, 466), "ккал", 26, GREY, 600, anchor="ls")
    for i, (label, g, part, tone) in enumerate((("Белки", 41, .62, "#6fc0ff"), ("Жиры", 9, .3, "#ffc56b"), ("Углеводы", 33, .5, "#b79cff"))):
        x = 70 + i * 196
        c.text((x, 512), label, 20, GREY, 600, anchor="ls")
        c.text((x + 172, 512), f"{g} г", 21, TEXT, 700, anchor="rs")
        c.bar((x, 530, x + 172, 540), part, tone, OFF)
    tiles(c, [("dumbbell", "План", "тренировок"), ("drop", "Вода", "и привычки"), ("moon", "Сон", "и прогресс")], 596, 88)
    return c.jpg()


CARDS = {"result": result, "badge": badge, "update": update}  # what a queued message (Outbox.card) may draw


def queued(card: dict) -> bytes:
    """Names and titles people typed lose their emoji: the poster's font has none."""
    from backend.bot.cards import NO_EMOJI

    clean = lambda v: [clean(i) for i in v] if isinstance(v, list) else NO_EMOJI.sub("", v).strip() if isinstance(v, str) else v  # noqa: E731
    return CARDS[card["kind"]](**{k: v if k == "text" else clean(v) for k, v in card.items() if k != "kind"})
