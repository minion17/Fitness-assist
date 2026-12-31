"""Private, user-requested month recap export (1080 × 1920).

Only selected-period aggregate statistics are rendered. No profile details,
exercise titles, individual nutrition records or body measurements reach media.
"""
from datetime import date
from math import isfinite

from PIL import Image

from backend.bot.cards import Card, K, SH, SW
from backend.bot.week_poster import NEX_ART, SKINS, _gym_background, _metric_icon


def poster_period(w: dict) -> str:
    a = date.fromisoformat(w["start"])
    b = date.fromisoformat(w["end"])
    return f"{a:%d.%m.%y} – {b:%d.%m.%y}"


def poster_header(w: dict) -> tuple[str, str, str]:
    month = ("ЯНВАРЬ", "ФЕВРАЛЬ", "МАРТ", "АПРЕЛЬ", "МАЙ", "ИЮНЬ",
             "ИЮЛЬ", "АВГУСТ", "СЕНТЯБРЬ", "ОКТЯБРЬ", "НОЯБРЬ", "ДЕКАБРЬ")
    return (month[date.fromisoformat(w["start"]).month - 1],
            "Итоги месяца" if w["complete"] else "Итоги на сегодня",
            poster_period(w))


def _positive(value):
    return isinstance(value, (float, int)) and not isinstance(value, bool) and isfinite(value) and value > 0


def _format(n):
    return f"{n:,.3f}".rstrip("0").rstrip(".").replace(",", " ").replace(".", ",")


def poster_metrics(w: dict) -> list[tuple[str, str, str]]:
    """Allowlist positive, recorded aggregate metrics; never substitute invented zeros."""
    rows = []
    if _positive(w.get("workouts")):
        rows.append(("training", _format(w["workouts"]), "Тренировок"))
    if _positive(w.get("strike_days")):
        rows.append(("strike", _format(w["strike_days"]), "Ударных дней"))
    elif _positive(w.get("active_days")):
        rows.append(("active", _format(w["active_days"]), "Активных дней"))
    if _positive(w.get("logged_days")):
        rows.append(("food", _format(w["logged_days"]), "Дней с питанием"))
    if _positive(w.get("water_l")) and _positive(w.get("water_days")):
        rows.append(("water", _format(w["water_l"]), "Литров воды"))
    return rows


def _fit(c: Card, text: str, max_width: int, size: int, *, family="Unbounded", weight=800):
    while c.width(text, size, weight, family) > max_width and size > 18:
        size -= 2
    return size


def _icon(c: Card, kind: str, xy: tuple[int, int]) -> None:
    classic = {"training": 0, "strike": 1, "water": 2}
    if kind in classic:
        _metric_icon(c, classic[kind], xy)
        return
    # Rounded native strokes, same dimensions as the existing weekly icons.
    x, y = xy
    s = 64 / 24
    col = c.p["accent_text"]
    width = 5 * K
    def point(p):
        return tuple(round((o + v*s)*K) for o,v in zip((x,y),p))
    def line(points):
        p = [point(v) for v in points]
        c.d.line(p, fill=col, width=width, joint="curve")
        for px, py in (p[0], p[-1]):
            r = width/2
            c.d.ellipse((px-r, py-r, px+r, py+r), fill=col)
    if kind == "food":
        # Fork and spoon, simpler than an emoji and always the theme accent.
        for dx in (4,7,10):
            line(((dx,3),(dx,9)))
        line(((4,9),(5.5,11),(8.5,11),(10,9)))
        line(((7,11),(7,21)))
        c.d.ellipse((*point((15,3)), *point((21,12))), outline=col, width=width)
        line(((18,12),(18,21)))
    else:
        c.d.rounded_rectangle((*point((3,5)),*point((21,21))), radius=round(2*s*K), outline=col, width=width)
        line(((7,3),(7,7))); line(((17,3),(17,7)))
        line(((3,10),(21,10))); line(((8,15),(11,18),(17,13)))


def _metric(c: Card, metric: tuple[str, str, str], x: int, y: int, width: int):
    kind, number, label = metric
    # One open rule per figure; no boxes, secondary captions or miniature footnotes.
    c.d.line((x*K,y*K,(x+width)*K,y*K),fill=c.p["track"],width=2*K)
    c.d.rounded_rectangle((x*K,(y-2)*K,(x+64)*K,(y+3)*K),radius=2*K,fill=c.p["accent"])
    _icon(c, kind, (x,y+85))
    max_size = 152 if width > 500 else 138
    size = _fit(c, number, width-85, max_size)
    color = "accent_text" if kind == "strike" else "text"
    c.text((x+83,y+28+(max_size-size)//2),number,size,color,800,"Unbounded")
    c.text((x,y+207),label,_fit(c,label,width,44,family="Manrope"),"text",750)


def render_month(w: dict, theme: str | None, accent: str | None, skin: str = "original") -> bytes:
    """Render a silent typographic month poster, with Telegram story UI safe areas."""
    c = Card(theme, accent, glow=None, size=(SW, SH))
    _gym_background(c, skin, theme)
    if theme != "light":
        c.glow(865,535,310,c.p["accent"],45)
    # Use two fine poster arcs as a quiet backdrop for NEX, not extra UI panels.
    for r in (190,245):
        c.d.arc(((865-r)*K,(550-r)*K,(865+r)*K,(550+r)*K),205,350,fill=c.p["track"],width=2*K)
    month, subtitle, dates = poster_header(w)
    c.d.rounded_rectangle((78*K,257*K,115*K,268*K),radius=5*K,fill=c.p["accent"])
    c.text((130,239),"NEXTLY",35,"text",800,"Unbounded")
    c.text((78,323),month,_fit(c,month,924,154),"accent_text",800,"Unbounded")
    c.text((80,520),subtitle,_fit(c,subtitle,625,58,family="Manrope"),"text",800)
    c.d.rounded_rectangle((82*K,624*K,87*K,682*K), radius=2*K, fill=c.p["accent"])
    c.text((105,626),dates,_fit(c,dates,620,42,family="Manrope"),"text",800)

    # Existing NEX is a secondary editorial accent. Keep the stats and date in front.
    skin = SKINS.get(skin, "white")
    with Image.open(NEX_ART / skin / "happy-still.webp") as src:
        nex = src.convert("RGBA")
        nex.thumbnail((320*K,320*K),Image.Resampling.LANCZOS)
        c.img.paste(nex, (690*K,476*K), nex)

    rows = poster_metrics(w)
    if not rows:
        c.d.line((78*K,925*K,1002*K,925*K),fill=c.p["track"],width=2*K)
        c.text((78,1000),"Пока нет записей",58,"text",800)
    elif len(rows) <= 2:
        first_y = 1035 if len(rows)==1 else 865
        for i, row in enumerate(rows):
            _metric(c,row,78,first_y+i*375,924)
    else:
        for i,row in enumerate(rows):
            x = 78+(i%2)*495
            y = 865+(i//2)*375
            width = 430 if len(rows)!=3 or i!=2 else 924
            _metric(c,row,x,y,width)
    if rows:
        # One qualifier for the entire poster, to avoid implying unrecorded activity.
        c.text((78,1600),"ПО ДАННЫМ ДНЕВНИКА",30,"muted",700,"Unbounded")
    return c.png()
