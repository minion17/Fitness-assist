"""User-initiated 9:16 weekly poster. Reuse Next's actual wave, never invent a render."""
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
import logging
import shutil
import subprocess

from PIL import Image, ImageDraw

from backend.bot.cards import Card, K, SW, SH, num

log = logging.getLogger(__name__)
NEX_ART = Path(__file__).resolve().parents[2] / "frontend/public/images/nex"
SKINS = {"original": "white", "lime": "lime", "black": "black"}
MONTHS = ("янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек")
WEEKDAYS = ("ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС")


def period(s: dict) -> str:
    a, b = date.fromisoformat(s["start"]), date.fromisoformat(s["end"])
    return (f"{a.day}–{b.day} {MONTHS[b.month-1]}" if (a.year,a.month)==(b.year,b.month) else
            f"{a.day} {MONTHS[a.month-1]} — {b.day} {MONTHS[b.month-1]}") + f"  /  {b.year}"


def value(n) -> str:
    return "—" if n is None else f"{n:g}".replace(".", ",")


def _art(s: dict, theme: str | None, accent: str | None) -> Card:
    c = Card(theme, accent, glow=None, size=(SW, SH))
    # Soft halo and fine technical contour lines; story safe area y=240..1670.
    c.glow(850, 470, 420, c.p["accent"], 40 if theme != "light" else 18)
    for i in range(4):
        # Use blended track instead of bright outlined tiles.
        r = 230+i*54
        c.d.arc([(845-r)*K,(450-r)*K,(845+r)*K,(450+r)*K], 205, 350,
                fill=c.p["track"], width=2*K)
    c.d.rounded_rectangle((78*K,260*K,115*K,271*K),radius=5*K,fill=c.p["accent"])
    c.text((130,243),"NEXTLY",35,"text",800,"Unbounded")
    c.text((1000,247),period(s),29,"muted",600,anchor="ra")
    c.text((78,335),"ИТОГИ",83,"text",800,"Unbounded")
    c.text((78,440),"НЕДЕЛИ",83,"accent_text",800,"Unbounded")
    c.text((80,554),"Движение вперёд, шаг за шагом",31,"muted",600)
    # One hierarchy: large ring and seven days; no oversized boxed grid.
    c.rect((78,658,1002,998),42,"card")
    cx,cy=259,825
    ratio=(s["norm_days"] or 0)/max(s["days"],1)
    c.ring(cx,cy,126,18,ratio,"accent")
    c.text((cx,cy-14),value(s["norm_days"]),102,"accent_text",800,"Unbounded",anchor="mm")
    c.text((cx,cy+70),f"из {s['days']}",32,"muted",600,anchor="mm")
    c.text((430,715),"Дней в норме",39,"text",800)
    c.text((430,778),"калорий (±10%)",31,"muted",600)
    c.text((430,835),f"Питание записано: {s['food_days']} из {s['days']}",29,"muted",600)
    start=date.fromisoformat(s["start"])
    for i,status in enumerate(s["statuses"]):
        x=450+i*76
        color={"norm":"accent","logged":"muted","empty":"track"}[status]
        c.rect((x,901,x+47,916),7,color)
        c.text((x+23,928),WEEKDAYS[(start.weekday()+i)%7],21,"muted",700,anchor="ma")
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
        c.text((x,y),val if isinstance(val,str) else value(val),64,"accent_text" if i==1 else "text",800,"Unbounded")
        c.text((x,y+82),label,30,"text",700)
        c.text((x,y+130),note,25,"muted",500)
    if s["best"]:
        b=s["best"]
        c.text((78,1504),"БЛИЖЕ ВСЕГО К НОРМЕ",25,"accent_text",700)
        c.text((78,1550),f"{WEEKDAYS[date.fromisoformat(b['date']).weekday()]} · {num(b['kcal'])} из {num(b['goal'])} ккал",34,"text",700)
    else:
        c.text((78,1518),"Каждая запись помогает видеть картину.",31,"muted",600)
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
    png_img.save(buf,"PNG",optimize=True)
    return buf.getvalue(),"png"
