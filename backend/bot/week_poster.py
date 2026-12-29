"""User-initiated 9:16 weekly poster. Reuse Next's actual wave, never invent a render."""
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
import logging
import shutil
import subprocess

from PIL import Image, ImageDraw, ImageFilter, ImageOps

from backend.bot.cards import Card, K, SW, SH, font

log = logging.getLogger(__name__)
NEX_ART = Path(__file__).resolve().parents[2] / "frontend/public/images/nex"
SKINS = {"original": "white", "lime": "lime", "black": "black"}
GYM_ART = NEX_ART.parent / "week-posters"
MONTHS = ("янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек")
WEEKDAYS = ("ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС")


def period(s: dict) -> str:
    a, b = date.fromisoformat(s["start"]), date.fromisoformat(s["end"])
    return (f"{a.day}–{b.day} {MONTHS[b.month-1]}" if (a.year,a.month)==(b.year,b.month) else
            f"{a.day} {MONTHS[a.month-1]} — {b.day} {MONTHS[b.month-1]}") + f" {b.year}"


def value(n) -> str:
    return "—" if n is None else f"{n:g}".replace(".", ",")


def gym_backdrop(skin: str) -> Path:
    return GYM_ART / f"{skin if skin in SKINS else 'original'}.webp"


def _gym_background(c: Card, skin: str, theme: str | None) -> None:
    # Same image per skin in the Mini App and the export. Shadow the headline,
    # fade the photo under the statistics and protect contrast on light themes.
    try:
        with Image.open(gym_backdrop(skin)) as src:
            photo = ImageOps.fit(src.convert("RGB"), c.img.size, Image.Resampling.LANCZOS)
        w, h = 108, 192
        mask = Image.new("L", (w, h))
        strength = 0.25 if theme == "light" else 0.81
        left = 0.10 if theme == "light" else 0.28
        mask.putdata([
            round(255 * strength * (left + (1-left) * (x/(w-1))) *
                  max(0.0, 1.0 - max(0.0, y/(h-1)-0.25)/0.58))
            for y in range(h) for x in range(w)
        ])
        c.img.paste(photo, (0, 0), mask.resize(c.img.size, Image.Resampling.BILINEAR))
    except (OSError, ValueError):
        log.warning("Weekly gym art unavailable; using themed backdrop")


def _neon(c: Card, xy, text: str, size: int, theme: str | None,
          weight=800, family="Unbounded", anchor="la") -> None:
    """A crisp number/word on top of a local color halo, not a blurred glyph."""
    if theme != "light":
        f = font(family, size, weight)
        x, y = (v*K for v in xy)
        left, top, right, bottom = c.d.textbbox((x,y), text, font=f, anchor=anchor)
        pad = 27*K
        mask = Image.new("L", (right-left+2*pad, bottom-top+2*pad))
        ImageDraw.Draw(mask).text((x-left+pad,y-top+pad),text,font=f,anchor=anchor,fill=235)
        glow = mask.filter(ImageFilter.GaussianBlur(8*K))
        c.img.paste(c.p["accent"], (left-pad,top-pad,right+pad,bottom+pad), glow)
    c.text(xy,text,size,"accent_text",weight,family,anchor)


def _art(s: dict, theme: str | None, accent: str | None, skin: str = "original", *, capture_base: bool = False) -> Card:
    c = Card(theme, accent, glow=None, size=(SW, SH))
    _gym_background(c, skin, theme)
    # Restrained accent halo and technical linework; story safe area y=240..1670.
    c.glow(850, 470, 390, c.p["accent"], 69 if theme != "light" else 15)
    if theme != "light":
        c.glow(110, 266, 44, c.p["accent"], 130)
    for i in range(4):
        # Use blended track instead of bright outlined tiles.
        r = 230+i*54
        c.d.arc([(845-r)*K,(450-r)*K,(845+r)*K,(450+r)*K], 205, 350,
                fill=c.p["track"], width=2*K)
    c.d.rounded_rectangle((78*K,260*K,115*K,271*K),radius=5*K,fill=c.p["accent"])
    c.text((130,243),"NEXTLY",35,"text",800,"Unbounded")
    if capture_base:
        c.entrance_base = c.img.copy()
    c.text((78,335),"ИТОГИ",83,"text",800,"Unbounded")
    _neon(c,(78,440),"НЕДЕЛИ",83,theme)
    date_label=period(s)
    date_size=38
    while c.width(date_label,date_size,700)>560 and date_size>25:
        date_size-=1
    c.text((80,561),date_label,date_size,"text",700)
    # Clean, unboxed graph; units are next to the row, not in a separate legend.
    c.text((78,705),"Ритм недели",39,"text",800)
    c.text((1002,715),"7 дней",28,"muted",700,anchor="ra")
    series=s["activity"]
    max_water=max(1,*(r["water_ml"] for r in series))
    for label,unit,y in (("Тренировки","кол-во",809),("Вода","литры",897),("Калории","% цели",990)):
        c.text((78,y),label,27,"text",700)
        c.text((78,y+37),unit,23,"muted",500)
    for i,r in enumerate(series):
        x=322+i*96
        cx=x+42
        c.text((cx,771),WEEKDAYS[date.fromisoformat(r["date"]).weekday()],23,"muted",700,anchor="ma")
        if r["workouts"]>0:
            c.rect((x+4,809,x+80,866),13,"track")
            _neon(c,(cx,838),str(r["workouts"]),32,theme,800,"Manrope",anchor="mm")
        else:
            c.text((cx,838),"—",27,"muted",600,anchor="mm")
        if r["water_ml"]>0:
            h=max(8,round(75*r["water_ml"]/max_water))
            c.rect((x+11,964-h,x+73,964),12,"water_soft")
            c.d.line(((x+18)*K, (964-h)*K,(x+66)*K,(964-h)*K),fill=c.p["water"],width=3*K)
            c.text((cx,941),value(round(r["water_ml"]/1000,1)),28,"text",800,anchor="mm")
        else:
            c.text((cx,941),"—",27,"muted",600,anchor="mm")
        pct=r.get("food_pct")
        shown=f"{pct}%" if pct is not None else "✓" if r["food"]!="empty" else "—"
        if r["food"]=="norm":
            c.rect((x+1,993,x+83,1049),13,"track")
        if pct is None and r["food"]!="empty":
            c.d.line(((cx-13)*K,1019*K,(cx-2)*K,1031*K,(cx+18)*K,1007*K),fill=c.p["accent_text"],width=4*K,joint="curve")
        else:
            size=26
            while c.width(shown,size,700)>78 and size>18:
                size-=1
            c.text((cx,1021),shown,size,"accent_text" if r["food"]=="norm" else "text" if pct is not None else "muted",700,anchor="mm")
    hint="— нет записей"
    if any(r["food"]!="empty" and r.get("food_pct") is None for r in series):
        hint += "   ·   записано без цели"
    c.text((1002,1072),hint,23,"muted",500,anchor="ra")
    # Open metric grid with restrained hairlines; no enclosing card or footer labels.
    c.d.line((78*K,1150*K,1002*K,1150*K),fill=c.p["track"],width=2*K)
    c.d.line((78*K,1388*K,1002*K,1388*K),fill=c.p["track"],width=2*K)
    weight=s["weight_delta"]
    weight_text=("+" if weight and weight>0 else "")+value(weight)
    metrics=((s["workouts"],"Тренировок","За 7 дней"),(s["streak"],"Дней подряд","Серия активности"),
             (s["water_l"],"Л воды в среднем",f"По записям: {s['water_days']} дн." if s["water_days"] else "Нет записей"),
             (weight_text,"Кг за неделю","Первый и последний замер" if weight is not None else "Нужны 2 замера"))
    for i,(val,label,note) in enumerate(metrics):
        x=78+(i%2)*495;y=1180+(i//2)*238
        shown=val if isinstance(val,str) else value(val)
        if shown == "—":
            c.text((x,y),shown,78,"muted",800,"Unbounded")
        else:
            _neon(c,(x,y),shown,78,theme)
        c.text((x,y+95),label,30,"text",700)
        c.text((x,y+143),note,25,"muted",500)
    return c


def _mascot(base: Image.Image, frame: Image.Image, size: tuple[int,int], opacity: float = 1.0) -> Image.Image:
    out=base.copy()
    # Same placement in static and animated media, relative to 1080x1920.
    scale=size[0]/SW
    side=round(400*scale)
    im=frame.convert("RGBA").resize((side,side),Image.LANCZOS)
    if opacity < 1:
        im.putalpha(im.getchannel("A").point(lambda x: round(x*opacity)))
    out.paste(im,(round(608*scale),round(296*scale)),im)
    return out


def entrance_opacity(t: float) -> tuple[float,float,float,float]:
    def ease(start: float, duration: float) -> float:
        x=max(0.0,min(1.0,(t-start)/duration))
        return 1-(1-x)**3
    return ease(0,.27),ease(.32,.36),ease(.82,.40),ease(1.34,.42)


def entrance_frame(base: Image.Image, final: Image.Image, t: float) -> Image.Image:
    # Composite only the changed bands, once per frame. The decorative backdrop
    # never flashes or moves; no repeated expensive text/gradient rendering.
    _,title,chart,metrics=entrance_opacity(t)
    out=base.copy()
    ratio=base.width/SW
    for a,b,alpha in ((312,680,title),(680,1135,chart),(1135,1690,metrics)):
        box=(0,round(a*ratio),base.width,round(b*ratio))
        if alpha>0:
            crop=final.crop(box)
            if alpha<1:
                crop=Image.blend(base.crop(box),crop,alpha)
            out.paste(crop,box[:2])
    return out


def render_week(s: dict, theme: str|None, accent: str|None, skin: str="original", motion: bool=False) -> tuple[bytes,str]:
    c=_art(s,theme,accent,skin,capture_base=motion)
    folder=NEX_ART/SKINS.get(skin,"white")
    still_path=folder/"happy-still.webp"
    animated_path=folder/"happy.webp"
    with Image.open(still_path) as src:
        png_img=_mascot(c.img.resize((SW,SH),Image.LANCZOS),src,(SW,SH))
    # No disk persistence beyond private encoding scratch; fail to a genuine PNG if tool/assets unavailable.
    if motion and shutil.which("ffmpeg"):
        try:
            size=(720,1280)
            final=c.img.resize(size,Image.LANCZOS)
            base=c.entrance_base.resize(size,Image.LANCZOS)
            with Image.open(animated_path) as animation, TemporaryDirectory(prefix="nextly-week-") as directory:
                if animation.n_frames < 2:
                    raise ValueError("mascot wave has no animation")
                tmp=Path(directory)
                # First reveal the actual waving Nex; then the title, graph and numbers.
                # Hold the finished poster for reading before the video ends.
                frames=96
                for i in range(frames):
                    t=i/24
                    animation.seek(min(animation.n_frames-1,round(min(t/2.6,1)*(animation.n_frames-1))))
                    _mascot(entrance_frame(base,final,t),animation,size,entrance_opacity(t)[0]).save(tmp/f"{i:03d}.jpg",quality=92)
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
    png_img.save(buf,"PNG",optimize=True)
    return buf.getvalue(),"png"
