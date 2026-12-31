"""Private, user-requested month recap export (1080 × 1920).

Only selected-period aggregate statistics are rendered. No profile details,
exercise titles, individual nutrition records or body measurements reach media.
"""
from datetime import date
from math import isfinite

from PIL import Image

from backend.bot.cards import Card, K, SH, SW
from backend.bot.week_poster import NEX_ART, SKINS, _gym_background, _metric_icon, _neon


def poster_period(w: dict) -> str:
    a = date.fromisoformat(w["start"])
    b = date.fromisoformat(w["end"])
    return f"{a:%d.%m.%y} – {b:%d.%m.%y}"


def _positive(value):
    return isinstance(value, (float, int)) and not isinstance(value, bool) and isfinite(value) and value > 0


def _format(n):
    return f"{n:,.3f}".rstrip("0").rstrip(".").replace(",", " ").replace(".", ",")


def poster_metrics(w: dict) -> list[tuple[str, str, str, str]]:
    """Allowlist positive, recorded aggregate metrics; never substitute invented zeros."""
    rows = []
    if _positive(w.get("workouts")):
        rows.append(("training", _format(w["workouts"]), "Тренировок", "Завершённые занятия"))
    if _positive(w.get("strike_days")):
        rows.append(("strike", _format(w["strike_days"]), "Ударных дней", "По дневнику"))
    elif _positive(w.get("active_days")):
        rows.append(("active", _format(w["active_days"]), "Активных дней", "По записям в Nextly"))
    if _positive(w.get("logged_days")):
        rows.append(("food", _format(w["logged_days"]), "Дней с дневником", "Записи о питании"))
    if _positive(w.get("water_l")) and _positive(w.get("water_days")):
        rows.append(("water", _format(w["water_l"]), "Литров воды", f"По записям: {_format(w['water_days'])} дн."))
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


def _metric(c: Card, metric: tuple[str,str,str,str], x: int, y: int, width: int, theme: str | None):
    kind, number, label, note = metric
    # No frames within frames: one open rule and one semantic icon per stat.
    c.d.line((x*K,y*K,(x+width)*K,y*K),fill=c.p["track"],width=2*K)
    line_color = c.p["accent"] if kind == "strike" else c.p["muted"]
    c.d.rounded_rectangle((x*K,(y-1)*K,(x+52)*K,(y+3)*K),radius=2*K,fill=line_color)
    _icon(c, kind, (x,y+70))
    size = _fit(c, number, width-86, 114)
    if kind == "strike":
        _neon(c,(x+82,y+25),number,size,theme)
    else:
        c.text((x+82,y+25),number,size,"text",800,"Unbounded")
    c.text((x,y+179),label,_fit(c,label,width,36,family="Manrope"),"text",750)
    c.text((x,y+232),note,_fit(c,note,width,27,family="Manrope",weight=500),"muted",500)


def render_month(w: dict, theme: str | None, accent: str | None, skin: str = "original") -> bytes:
    """Render a single silent PNG using the corresponding weekly design assets."""
    c = Card(theme, accent, glow=None, size=(SW, SH))
    _gym_background(c, skin, theme)
    if theme != "light":
        c.glow(850,470,365,c.p["accent"],60)
    for i in range(3):
        r=245+i*60
        c.d.arc(((845-r)*K,(450-r)*K,(845+r)*K,(450+r)*K),205,350,fill=c.p["track"],width=2*K)
    # Leave Telegram story UI safe area free.
    c.d.rounded_rectangle((78*K,257*K,115*K,268*K),radius=5*K,fill=c.p["accent"])
    c.text((130,239),"NEXTLY",35,"text",800,"Unbounded")
    c.text((78,333),"ИТОГИ",79,"text",800,"Unbounded")
    title = "МЕСЯЦА" if w["complete"] else "НА СЕГОДНЯ"
    _neon(c,(78,440),title,_fit(c,title,490 if not w["complete"] else 530,79),theme)
    c.d.rounded_rectangle((80*K,563*K,84*K,614*K), radius=2*K, fill=c.p["accent"])
    c.text((97,568),poster_period(w),38,"text",750)
    month_label = ("ЯНВАРЬ","ФЕВРАЛЬ","МАРТ","АПРЕЛЬ","МАЙ","ИЮНЬ","ИЮЛЬ","АВГУСТ","СЕНТЯБРЬ","ОКТЯБРЬ","НОЯБРЬ","ДЕКАБРЬ")[date.fromisoformat(w["start"]).month-1]
    c.text((78,649),month_label,30,"muted",700,"Unbounded")
    # Existing themed NEX render; preserve transparent cut-out and facial details.
    skin = SKINS.get(skin, "white")
    with Image.open(NEX_ART / skin / "happy-still.webp") as src:
        nex = src.convert("RGBA")
        nex.thumbnail((460*K,460*K),Image.Resampling.LANCZOS)
        c.img.paste(nex, (560*K,303*K), nex)
    rows=poster_metrics(w)
    if not rows:
        c.d.line((78*K,920*K,1002*K,920*K),fill=c.p["track"],width=2*K)
        c.text((78,977),"Пока нет записей",48,"text",750)
        c.text((78,1057),"Итоги появятся после занятий и записей.",33,"muted",500)
    elif len(rows) <= 2:
        # Give sparse months the same editorial treatment rather than 3 dead tiles.
        for i, row in enumerate(rows):
            _metric(c,row,78,930+i*355,924,theme)
    else:
        for i,row in enumerate(rows):
            x=78+(i%2)*495
            y=845+(i//2)*375
            width=430
            if len(rows)==3 and i==2:
                width=924
            _metric(c,row,x,y,width,theme)
    return c.png()
