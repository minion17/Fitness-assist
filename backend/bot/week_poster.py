"""User-initiated 9:16 weekly poster. Reuse Next's actual wave, never invent a render."""
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
import logging
import math
import re
import shutil
import subprocess

from PIL import Image, ImageDraw, ImageFilter, ImageOps

from backend.bot.cards import Card, K, SW, SH, font

log = logging.getLogger(__name__)
NEX_ART = Path(__file__).resolve().parents[2] / "frontend/public/images/nex"
SKINS = {"original": "white", "lime": "lime", "black": "black"}
GYM_ART = NEX_ART.parent / "week-posters"
MONTHS = ("янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек")



def period(s: dict) -> str:
    a, b = date.fromisoformat(s["start"]), date.fromisoformat(s["end"])
    if a==b:
        return f"{b.day} {MONTHS[b.month-1]} {b.year}"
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
          weight=800, family="Unbounded", anchor="la", color: str | None=None) -> None:
    """A crisp number/word on top of a local color halo, not a blurred glyph."""
    glow_color=color or c.p["accent"]
    if theme != "light":
        f = font(family, size, weight)
        x, y = (v*K for v in xy)
        left, top, right, bottom = c.d.textbbox((x,y), text, font=f, anchor=anchor)
        pad = 27*K
        mask = Image.new("L", (right-left+2*pad, bottom-top+2*pad))
        ImageDraw.Draw(mask).text((x-left+pad,y-top+pad),text,font=f,anchor=anchor,fill=185 if color else 235)
        glow = mask.filter(ImageFilter.GaussianBlur(8*K))
        c.img.paste(glow_color, (left-pad,top-pad,right+pad,bottom+pad), glow)
    c.text(xy,text,size,color or "accent_text",weight,family,anchor)


# The timeline mirrors weekRecapData.ts and weekRecapPoster.css.
def _ease(t: float, start: float, duration: float) -> float:
    x=max(0.0,min(1.0,(t-start)/duration))
    return 1-(1-x)**3


def metric_stage(t: float, index: int) -> float:
    return _ease(t, .95+.18*index, .52)


def metric_count(n, t: float, index: int, places: int=1, signed: bool=False) -> str:
    if n is None:
        return "—"
    progress=_ease(t,.95+.18*index,1.15)
    factor=10**places
    v=math.copysign(math.floor(abs(n)*progress*factor+.5)/factor,n)
    if progress==1: v=n
    if v==0: v=0
    return ("+" if signed and v>0 else "")+value(v)


def _metrics(s: dict):
    weight=s["weight_delta"]
    days=s["days"]
    span="Сегодня" if days==1 else f"За {days} {'дня' if days in (2,3,4) else 'дней'}"
    return ((s["workouts"],0,False,"Тренировок",span),
            (s["strike_days"],0,False,"Ударных дней",span),
            (s["water_l"],1,False,"Л воды в среднем",f"По записям: {s['water_days']} дн." if s["water_days"] else "Нет записей"),
            (weight,1,True,"Кг за неделю","Первый и последний замер" if weight is not None else "Нужны 2 замера"))


def _metric_xy(i: int) -> tuple[int,int]:
    return 78+(i%2)*495, 850+(i//2)*400


def metric_color(i: int, colors: dict) -> str:
    # One theme accent for the streak; all other metrics use neutral ink.
    return colors["accent_text"] if i==1 else colors["text"]


def _metric_number(c: Card, xy, shown: str, theme: str | None, index: int) -> None:
    size=114
    while c.width(shown,size,800,"Unbounded")>335 and size>42:
        size-=2
    if shown=="—":
        c.text(xy,shown,size,"muted",800,"Unbounded")
    elif index==1:
        _neon(c,xy,shown,size,theme,color=metric_color(index,c.p))
    else:
        c.text(xy,shown,size,metric_color(index,c.p),800,"Unbounded")


# Native supersampled rounded vector icons. Their curves mirror the Mini App;
# each symbol is one accent color, with no extra palette or boxed frame.
def _curve(points, controls):
    start=points[-1]
    p1,p2,p3=controls
    for j in range(1,13):
        t=j/12; q=1-t
        points.append(tuple(q**3*start[k]+3*q*q*t*p1[k]+3*q*t*t*p2[k]+t**3*p3[k] for k in (0,1)))
    return points


def _drop_path():
    p=[(12,3)]
    for c in (((10,6),(5,11),(5,15)),((5,19),(8,21),(12,21)),((16,21),(19,19),(19,15)),((19,11),(14,6),(12,3))):
        _curve(p,c)
    return p


def _flame_path():
    p=[(12,21)]
    for c in (((8.5,21),(6,18.6),(6,15.2)),((6,11),(9,8),(10,3.5)),((13,5.5),(14,9),(13,12)),((14.2,11),(15,10),(15,9.2)),((17,11),(18,13),(18,15.2)),((18,18.6),(15.5,21),(12,21))):
        _curve(p,c)
    return p


def _metric_icon(c: Card, index: int, xy, phase: float=0) -> None:
    x,y=xy
    scale=64/24
    wobble=math.sin(phase) if index==1 else 0
    yscale=1+.10*wobble
    color=c.p["accent_text"]; width=5*K
    def point(p):
        px,py=p
        return (round((x+(px+(21-py)*.065*wobble)*scale)*K),
                round((y+(21+(py-21)*yscale)*scale)*K))
    def line(path):
        points=[point(p) for p in path]
        c.d.line(points,fill=color,width=width,joint="curve")
        r=width/2
        for px,py in (points[0],points[-1]):
            c.d.ellipse((px-r,py-r,px+r,py+r),fill=color)
    def box(a,b,r=2):
        c.d.rounded_rectangle((*point(a),*point(b)),radius=round(r*scale*K),outline=color,width=width)
    if index==0:
        box((4,5.5),(8,18.5),1.5)
        box((16,5.5),(20,18.5),1.5)
        line(((8,12),(16,12)));line(((1.8,9),(1.8,15)));line(((22.2,9),(22.2,15)))
    elif index==1:
        c.d.polygon([point(p) for p in _flame_path()], fill=color)
    elif index==2:
        line(_drop_path())
        p=[(8,15)];_curve(p,((8,17),(10,18.5),(12,18.5)));line(p)
    else:
        box((3.5,4),(20.5,20),2)
        p=[(8,10)];_curve(p,((10,7.6),(14,7.6),(16,10)));line(p)
        line(((12,12.5),(14.5,9)))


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
    parts=re.match(r"^(\d+–\d+) (.+)$",date_label)
    c.d.rounded_rectangle((80*K,565*K,84*K,615*K),radius=2*K,fill=c.p["accent"])
    if parts:
        c.text((96,560),parts[1],46,"text",800,"Unbounded")
        next_x=96+c.width(parts[1],46,800,"Unbounded")+18
        c.text((round(next_x),577),parts[2].upper(),30,"text",650)
    else:
        date_size=34
        while c.width(date_label,date_size,700)>470 and date_size>23:
            date_size-=1
        c.text((96,567),date_label,date_size,"text",700)
    # Four large, independent results. Subtle lines and no enclosed chart.
    for i,(val,places,signed,label,note) in enumerate(_metrics(s)):
        x,y=_metric_xy(i)
        line=y-48
        c.d.line((x*K,line*K,(x+430)*K,line*K),fill=c.p["track"],width=2*K)
        c.d.rounded_rectangle((x*K,(line-1)*K,(x+56)*K,(line+3)*K),radius=2*K,fill=metric_color(i,c.p) if val is not None else c.p["muted"])
        if i!=1: _metric_icon(c,i,(x,y+43))
        c.text((x,y+143),label,32,"text",700)
        c.text((x,y+192),note,25,"muted",500)
    if capture_base:
        c.metric_base = c.img.copy()
    _metric_icon(c,1,(_metric_xy(1)[0],_metric_xy(1)[1]+43))
    for i,(val,places,signed,_,_) in enumerate(_metrics(s)):
        x,y=_metric_xy(i)
        _metric_number(c,(x+83,y),metric_count(val,3,i,places,signed),theme,i)
    return c


def _mascot(base: Image.Image, frame: Image.Image, size: tuple[int,int], opacity: float = 1.0) -> Image.Image:
    out=base.copy()
    # Same placement in static and animated media, relative to 1080x1920.
    scale=size[0]/SW
    side=round(470*scale)
    im=frame.convert("RGBA").resize((side,side),Image.LANCZOS)
    if opacity < 1:
        im.putalpha(im.getchannel("A").point(lambda x: round(x*opacity)))
    out.paste(im,(round(565*scale),round(290*scale)),im)
    return out


def entrance_opacity(t: float) -> tuple[float,float]:
    return _ease(t,0,.65),_ease(t,.30,.52)


def _metric_patch(c: Card, i: int, shown: str, theme: str | None, size: tuple[int,int]):
    # Render only an individual metric's crop at native supersampling, not the
    # full portrait each frame. The small cached patches preserve crisp type.
    x,y=_metric_xy(i)
    box=(x-35,y-60,x+465,y+255)
    patch=object.__new__(Card)
    patch.p=c.p
    patch.img=c.metric_base.crop(tuple(v*K for v in box))
    patch.d=ImageDraw.Draw(patch.img)
    _metric_number(patch,(x+83-box[0],y-box[1]),shown,theme,i)
    scale=size[0]/SW
    dst=tuple(round(v*scale) for v in box)
    return dst,patch.img.resize((dst[2]-dst[0],dst[3]-dst[1]),Image.Resampling.LANCZOS)


def _animate_flame(out: Image.Image, base: Image.Image, c: Card, t: float) -> None:
    alpha=metric_stage(t,1)
    if alpha<=0: return
    x,y=_metric_xy(1)
    box=(x-7,y+32,x+72,y+118)
    patch=object.__new__(Card)
    patch.p=c.p
    patch.img=c.metric_base.crop(tuple(v*K for v in box))
    patch.d=ImageDraw.Draw(patch.img)
    _metric_icon(patch,1,(x-box[0],y+43-box[1]),2*math.pi*(t-1.13)/1.6)
    ratio=base.width/SW
    dst=tuple(round(v*ratio) for v in box)
    pic=patch.img.resize((dst[2]-dst[0],dst[3]-dst[1]),Image.Resampling.LANCZOS)
    out.paste(Image.blend(base.crop(dst),pic,alpha) if alpha<1 else pic,dst[:2])


def entrance_frame(base: Image.Image, final: Image.Image, c: Card, s: dict, theme: str|None, t: float, cache: dict) -> Image.Image:
    _,title=entrance_opacity(t)
    if t>=2.65:
        out=final.copy()
        _animate_flame(out,base,c,t)
        return out
    out=base.copy()
    ratio=base.width/SW
    box=(0,round(312*ratio),base.width,round(720*ratio))
    if title>0:
        out.paste(Image.blend(base.crop(box),final.crop(box),title),box[:2])
    for i,(val,places,signed,_,_) in enumerate(_metrics(s)):
        a=metric_stage(t,i)
        if a<=0: continue
        shown=metric_count(val,t,i,places,signed)
        key=(i,shown)
        if key not in cache:
            cache[key]=_metric_patch(c,i,shown,theme,base.size)
            # Limit memory even with very large counters.
            if len(cache)>24: cache.pop(next(iter(cache)))
        dst,patch=cache[key]
        out.paste(Image.blend(base.crop(dst),patch,a) if a<1 else patch,dst[:2])
    _animate_flame(out,base,c,t)
    return out


def week_still(s: dict, theme: str | None, accent: str | None) -> bytes:
    """The bot's weekly report: the same poster as a light JPEG."""
    c = _art(s, theme, accent)
    with Image.open(NEX_ART / "white" / "happy-still.webp") as src:
        c.img = _mascot(c.img, src, c.img.size)
    return c.jpg()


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
                # First reveal the actual waving Nex; then the title and counters.
                # Hold the finished poster for reading before the video ends.
                frames=120
                cache={}
                for i in range(frames):
                    t=i/24
                    animation.seek(min(animation.n_frames-1,round(min(t/2.6,1)*(animation.n_frames-1))))
                    _mascot(entrance_frame(base,final,c,s,theme,t,cache),animation,size,entrance_opacity(t)[0]).save(tmp/f"{i:03d}.jpg",quality=92)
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
