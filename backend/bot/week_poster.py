"""The weekly 9:16 poster: stories and saving from the app, and the bot's own weekly report. Nex waves over an empty gym
tinted in the person's accent colour (rendered by design/nex-3d-v3/posters.py hall). Always dark, whatever the app's theme.
The app shows the same poster in CSS: frontend/src/weekRecapPoster.css."""
from datetime import date
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory
import logging
import shutil
import subprocess

from PIL import Image, ImageChops, ImageColor, ImageDraw, ImageFilter

from backend.bot.cards import SH, SW, THEMES, Card, K, font, num
from backend.bot.posters import _fit, _pic

log = logging.getLogger(__name__)
NEX_ART = Path(__file__).resolve().parents[2] / "frontend/public/images/nex"
HALL = NEX_ART / "hall.webp"
SKINS = {"original": "white", "lime": "lime", "black": "black"}
MONTHS = ("янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек")
WEEKDAYS = ("ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС")


def period(s: dict) -> tuple[str, str]:
    """The big and the small part of the dates: "21–27", "ДЕК 2026"."""
    a, b = date.fromisoformat(s["start"]), date.fromisoformat(s["end"])
    tail = f"{MONTHS[b.month-1].upper()} {b.year}"
    if a == b:
        return str(b.day), tail
    return (f"{a.day}–{b.day}", tail) if a.month == b.month else (f"{a.day}.{a.month:02d}–{b.day}.{b.month:02d}", str(b.year))


def value(n) -> str:
    return "—" if n is None else f"{n:g}".replace(".", ",")


@lru_cache(maxsize=6)
def _hall(accent: str, bg: str) -> Image.Image:
    """The gym in the accent colour, melting into the poster's background on the left and at the bottom."""
    size = (SW * K, SH * K)
    with Image.open(HALL) as src:
        grey = src.convert("L").resize((SW * K, round(src.height * SW / src.width) * K), Image.LANCZOS)
    warm = tuple(round(v * .75 + 255 * .25) for v in ImageColor.getrgb(accent))  # not neon: a lamp of that colour
    tinted = ImageChops.multiply(Image.merge("RGB", [grey] * 3), Image.new("RGB", grey.size, warm))
    ease = lambda t: max(0, min(1, t)) ** 2 * (3 - 2 * max(0, min(1, t)))  # noqa: E731
    across, down = Image.new("L", (270, 1)), Image.new("L", (1, 300))
    across.putdata([round(255 * (.10 + .90 * ease((x - 60) / 170))) for x in range(270)])
    down.putdata([round(255 * .92 * ease((288 - y) / 190)) for y in range(300)])
    mask = ImageChops.multiply(across.resize(grey.size, Image.BICUBIC), down.resize(grey.size, Image.BICUBIC))
    out = Image.new("RGB", size, bg)
    out.paste(tinted, (0, 0), mask)
    return out


@lru_cache(maxsize=8)
def _mark(icon: str, size: int) -> Image.Image:
    """A line icon as a mask, drawn 4 times larger: at this size its curves would show steps."""
    big = Card("dark", glow=None, size=(size * 2, size * 2))
    big.img.paste("#000000", (0, 0, *big.img.size))
    _pic(big, icon, size, size, round(size * 1.9), "#ffffff")
    return big.img.convert("L").resize((size, size), Image.LANCZOS)


def _shine(c: Card, xy, s: str, size: int, anchor: str = "ls") -> None:
    """Accent display text with a soft neon glow."""
    pad, w = 40, round(c.width(s, size, 800, "Unbounded"))
    glow = Image.new("RGBA", ((w + 2 * pad) * K, (size + 2 * pad) * K), (0, 0, 0, 0))
    ImageDraw.Draw(glow).text((pad * K, (size + pad) * K), s, font=font("Unbounded", size, 800), fill=c.p["accent"] + "a0", anchor=anchor)
    glow = glow.filter(ImageFilter.GaussianBlur(11 * K))
    c.img.paste(glow, (round((xy[0] - pad) * K), round((xy[1] - size - pad) * K)), glow)
    c.text(xy, s, size, "accent", 800, "Unbounded", anchor)


def _rule(c: Card, x0: int, x1: int, y: int, lit: bool = False) -> None:
    c.rect((x0, y, x1, y + 2), 1, "track")
    c.rect((x0, y - 1, x0 + 56, y + 3), 2, "accent" if lit else "text")


def _art(s: dict, theme: str | None, accent: str | None) -> Card:
    # story safe area y=240..1670
    c = Card("dark", THEMES["green"]["accent"] if theme == "green" else accent, glow=None, size=(SW, SH))
    c.img = _hall(c.p["accent"], c.p["bg"]).copy()
    c.d = ImageDraw.Draw(c.img)
    for i in range(4):
        r = 230 + i * 54
        c.d.arc([(845-r)*K, (450-r)*K, (845+r)*K, (450+r)*K], 205, 350, fill="#3a3d44", width=2*K)
    c.rect((78, 260, 115, 271), 5, "accent")
    c.text((130, 243), "NEXTLY", 35, "text", 800, "Unbounded")
    c.text((78, 418), "ИТОГИ", 83, "text", 800, "Unbounded", "ls")
    _shine(c, (78, 523), "НЕДЕЛИ", 83)
    big, small = period(s)
    c.rect((79, 565, 84, 615), 2, "accent")
    c.text((97, 606), big, 46, "text", 800, "Unbounded", "ls")
    c.text((97 + c.width(big, 46, 800, "Unbounded") + 18, 606), small, 30, "text", 700, anchor="ls")

    weight, days = s["weight_delta"], s["days"]
    span = "Сегодня" if days == 1 else f"За {days} {'день' if days % 10 == 1 and days != 11 else 'дня' if days in (2, 3, 4) else 'дней'}"
    metrics = (("dumbbell", value(s["workouts"]), "Тренировок", span),
               ("flame", value(s["active_days"]), "Ударных дней", f"Серия сейчас: {s['streak']} дн." if s["streak"] else span),
               ("drop", value(s["water_l"]), "Л воды в среднем", f"По записям: {s['water_days']} дн." if s["water_days"] else "Нет записей"),
               ("scale", ("+" if weight and weight > 0 else "") + value(weight), "Кг за неделю",
                "Первый и последний замер" if weight is not None else "Нужны 2 замера"))
    for i, (icon, val, label, note) in enumerate(metrics):
        x, y = 78 + (i % 2) * 495, 752 + (i // 2) * 290
        _rule(c, x, x + 430, y, i == 1)
        mark = _mark(icon, 62 * K)
        c.img.paste(Image.new("RGB", mark.size, c.p["accent"]), (x * K, (y + 81) * K), mark)
        size = _fit_wide(c, val, 104, 340)
        if i == 1:
            _shine(c, (x + 84, y + 150), val, size)
        else:
            c.text((x + 84, y + 150), val, size, "text", 800, "Unbounded", "ls")
        c.text((x, y + 208), label, 34, "text", 700, anchor="ls")
        c.text((x, y + 246), note, 27, "muted", 500, anchor="ls")

    # calories by day against each day's own norm
    _rule(c, 78, 1003, 1332)
    c.text((78, 1392), "Калории по дням", 34, "text", 700, anchor="ls")
    c.text((1003, 1392), f"в норме {s['norm_days']} из {days}" if s["norm_days"] is not None else "пока нет записей", 30, "accent", 700, anchor="rs")
    top, bottom = 1424, 1574
    peak = max([1, *(max(b["kcal"], b["goal"] * 1.1) for b in s["bars"])])
    start = date.fromisoformat(s["start"])
    for i, (b, status) in enumerate(zip(s["bars"], s["statuses"], strict=True)):
        x = 78 + i * 135
        c.rect((x, top, x + 115, bottom), 14, "#1b1d22")
        if b["kcal"]:
            c.rect((x, min(bottom - 28, bottom - (bottom - top) * b["kcal"] / peak), x + 115, bottom), 14, "accent" if status == "norm" else "#70747e")
        if b["goal"]:
            y = bottom - (bottom - top) * b["goal"] / peak
            c.rect((x, y - 1, x + 115, y + 2), 1, "#f2f3f5")
        c.text((x + 57, 1608), WEEKDAYS[(start.weekday() + i) % 7], 24, "muted", 700, anchor="ms")
    if s["avg_kcal"]:
        line = f"В среднем {num(s['avg_kcal'])} ккал в день"
        if s["best"]:
            line += f"  ·  ближе всего к норме {WEEKDAYS[date.fromisoformat(s['best']['date']).weekday()].lower()}"
    else:
        line = "Запиши еду, и здесь появится картина недели"
    c.text((78, 1662), line, _fit(c, line, 28, 925, 600), "muted", 600, anchor="ls")
    return c


def _fit_wide(c: Card, s: str, size: int, width: int) -> int:
    while c.width(s, size, 800, "Unbounded") > width:
        size -= 2
    return size


def _mascot(base: Image.Image, frame: Image.Image, size: tuple[int,int]) -> Image.Image:
    out=base.copy()
    # Same placement in static and animated media, relative to 1080x1920.
    scale=size[0]/SW
    side=round(476*scale)
    im=frame.convert("RGBA").resize((side,side),Image.LANCZOS)
    out.paste(im,(round(566*scale),round(276*scale)),im)
    return out


def week_still(s: dict, theme: str | None, accent: str | None) -> bytes:
    """The bot's weekly report: the same poster as a light JPEG."""
    c = _art(s, theme, accent)
    with Image.open(NEX_ART / "white" / "happy-still.webp") as src:
        c.img = _mascot(c.img, src, c.img.size)
    return c.jpg()


def render_week(s: dict, theme: str|None, accent: str|None, skin: str="original", motion: bool=False) -> tuple[bytes,str]:
    c=_art(s,theme,accent)
    folder=NEX_ART/SKINS.get(skin,"white")
    still_path=folder/"happy-still.webp"
    animated_path=folder/"happy.webp"
    with Image.open(still_path) as src:
        png_img=_mascot(c.img.resize((SW,SH),Image.LANCZOS),src,(SW,SH))
    # No disk persistence beyond private encoding scratch; fail to a genuine PNG if tool/assets unavailable.
    if motion and shutil.which("ffmpeg"):
        try:
            size=(720,1280)
            base=c.img.resize(size,Image.LANCZOS)
            with Image.open(animated_path) as animation, TemporaryDirectory(prefix="nextly-week-") as directory:
                if animation.n_frames < 2:
                    raise ValueError("mascot wave has no animation")
                tmp=Path(directory)
                # Existing wave is 2.6 s / 78 frames. Sample to 24 fps; keep actual image motion.
                frames=62
                for i in range(frames):
                    animation.seek(min(animation.n_frames-1,round(i*(animation.n_frames-1)/(frames-1))))
                    _mascot(base,animation,size).save(tmp/f"{i:03d}.jpg",quality=92)
                out=tmp/"poster.mp4"
                subprocess.run(["ffmpeg","-nostdin","-v","error","-framerate","24","-i",str(tmp/"%03d.jpg"),
                                "-c:v","libx264","-pix_fmt","yuv420p","-preset","veryfast","-crf","22",
                                "-threads","2","-movflags","+faststart",str(out)],check=True,timeout=20,
                               stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
                data=out.read_bytes()
                if len(data)>5_000_000 or b"ftyp" not in data[:32]:
                    raise ValueError("encoded file is too large or invalid")
                return data,"mp4"
        except (OSError,subprocess.SubprocessError,ValueError):
            log.warning("Weekly poster motion unavailable; using PNG")
    import io
    buf=io.BytesIO()
    png_img.save(buf,"PNG")
    return buf.getvalue(),"png"
