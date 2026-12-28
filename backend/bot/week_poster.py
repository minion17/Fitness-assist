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
            f"{a.day} {MONTHS[a.month-1]} — {b.day} {MONTHS[b.month-1]}") + f"  /  {b.year}"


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


def _art(s: dict, theme: str | None, accent: str | None, skin: str = "original") -> Card:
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
    date_label = period(s)
    date_size = 35
    while c.width(date_label,date_size,800) > 445 and date_size > 23:
        date_size -= 1
    date_left = 1002-c.width(date_label,date_size,800)-44
    c.rect((date_left,231,1002,301),22,"card")
    c.d.rounded_rectangle((round(date_left*K),231*K,1002*K,301*K),radius=22*K,outline=c.p["accent"],width=2*K)
    c.text((980,247),date_label,date_size,"text",800,anchor="ra")
    c.text((78,335),"ИТОГИ",83,"text",800,"Unbounded")
    _neon(c,(78,440),"НЕДЕЛИ",83,theme)
    c.text((80,554),"Движение вперёд, шаг за шагом",31,"muted",600)
    # Three independent activity lanes; no made-up combined score.
    c.rect((78,658,1002,998),42,"card")
    c.text((122,684),"Ритм недели",39,"text",800)
    _neon(c,(958,698),"7 дней",28,theme,700,"Manrope",anchor="ra")
    series=s["activity"]
    max_water=max(1,*(r["water_ml"] for r in series))
    for label,y in (("Тренировки",786),("Вода",852),("Питание",920)):
        c.text((122,y),label,27,"text",700)
    for i,r in enumerate(series):
        x=372+i*90
        c.text((x+34,750),WEEKDAYS[date.fromisoformat(r["date"]).weekday()],23,"muted",700,anchor="ma")
        c.rect((x,784,x+68,831),14,"track")
        if r["workouts"]>0:
            _neon(c,(x+34,807),str(r["workouts"]),36,theme,800,"Manrope",anchor="mm")
        else:
            c.text((x+34,807),"·",30,"muted",700,anchor="mm")
        c.d.line((x*K,906*K,(x+68)*K,906*K),fill=c.p["track"],width=2*K)
        if r["water_ml"]>0:
            h=max(8,round(56*r["water_ml"]/max_water))
            c.rect((x+17,906-h,x+51,906),9,"water")
        else:
            c.rect((x+24,901,x+44,906),2,"track")
        c.rect((x,921,x+68,966),14,"track")
        if r["food"]=="norm":
            c.d.line(((x+18)*K,943*K,(x+30)*K,955*K,(x+51)*K,932*K),fill=c.p["accent_text"],width=5*K,joint="curve")
        elif r["food"]=="logged":
            c.d.ellipse(((x+24)*K,933*K,(x+44)*K,953*K),fill=c.p["muted"])
        else:
            c.d.ellipse(((x+31)*K,940*K,(x+37)*K,946*K),fill=c.p["muted"])
    # Four metrics in a single quiet surface, with thin internal dividers.
    c.rect((78,1036,1002,1466),42,"card")
    c.d.line((540*K,1073*K,540*K,1429*K),fill=c.p["track"],width=2*K)
    c.d.line((115*K,1251*K,965*K,1251*K),fill=c.p["track"],width=2*K)
    weight=s["weight_delta"]
    weight_text=("+" if weight and weight>0 else "")+value(weight)
    metrics=((s["workouts"],"Тренировок","За 7 дней"),(s["streak"],"Дней подряд","Серия активности"),
             (s["water_l"],"Л воды в среднем",f"По записям: {s['water_days']} дн." if s["water_days"] else "Нет записей"),
             (weight_text,"Кг за неделю","Первый и последний замер" if weight is not None else "Нужны 2 замера"))
    for i,(val,label,note) in enumerate(metrics):
        x=122+(i%2)*462;y=1065+(i//2)*215
        shown=val if isinstance(val,str) else value(val)
        if shown == "—":
            c.text((x,y),shown,78,"muted",800,"Unbounded")
        else:
            _neon(c,(x,y),shown,78,theme)
        c.text((x,y+95),label,30,"text",700)
        c.text((x,y+143),note,25,"muted",500)
    c.d.line((80*K,1535*K,91*K,1546*K,109*K,1525*K),fill=c.p["accent_text"],width=4*K,joint="curve")
    c.text((122,1518),"питание в норме",27,"text",600)
    c.d.ellipse((425*K,1530*K,440*K,1545*K),fill=c.p["muted"])
    c.text((454,1518),"есть запись",27,"muted",600)
    c.text((78,1630),"ДНЕВНИК  /  ТРЕНИРОВКИ  /  ПРОГРЕСС",24,"muted",700)
    return c


def _mascot(base: Image.Image, frame: Image.Image, size: tuple[int,int]) -> Image.Image:
    out=base.copy()
    # Same placement in static and animated media, relative to 1080x1920.
    scale=size[0]/SW
    side=round(350*scale)
    im=frame.convert("RGBA").resize((side,side),Image.LANCZOS)
    out.paste(im,(round(650*scale),round(300*scale)),im)
    return out


def render_week(s: dict, theme: str|None, accent: str|None, skin: str="original", motion: bool=False) -> tuple[bytes,str]:
    c=_art(s,theme,accent,skin)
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
    png_img.save(buf,"PNG",optimize=True)
    return buf.getvalue(),"png"
