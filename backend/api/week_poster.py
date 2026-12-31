"""Weekly poster data and explicitly issued temporary media links."""
import asyncio
from datetime import date, timedelta
from collections import OrderedDict
import secrets
import time

from fastapi import HTTPException, Response
from sqlalchemy import select

from backend.api import legal
from backend.api.daily import active_days, streak
from backend.api.stats import daily_series, targets
from backend.core import clock
from backend.core.nutrition import day_goals
from backend.core.week_recap import summarize, is_strike_day
from backend.database.models import BodyMeasurement, FrozenDay, Profile

TTL = 600
MAX_MEDIA = 16
_media = OrderedDict()
_motion_lock = asyncio.Lock()
_render_slots = asyncio.Semaphore(2)


async def week_metrics(session, user, end: date | None):
    if legal.ready() and not legal.agreed(user):
        raise HTTPException(403,"Сначала подтверди актуальное согласие")
    today=clock.today()
    end=end or today
    if not today-timedelta(days=7)<=end<=today:
        raise HTTPException(422,"Обнови итоги недели")
    return await collect(session,user,end-timedelta(days=6),end)


async def collect(session, user, start: date, end: date) -> dict:
    """The poster's numbers for any few days in a row."""
    profile=await session.get(Profile,user.id)
    rows=await daily_series(session,user,start,end)
    for r in rows:
        r["kcal"]=round(r["kcal"])
    day_goals(targets(profile),profile,rows)
    days=await active_days(session,user,end-timedelta(days=365))
    for d in await session.scalars(select(FrozenDay.day).where(FrozenDay.user_id==user.id,FrozenDay.day>=end-timedelta(days=365),FrozenDay.day<=end)):
        days.setdefault(d,{"kcal":0,"water_ml":0,"workouts":0})["frozen"]=True
    for row in rows:
        row["strike"]=is_strike_day(days.get(date.fromisoformat(row["date"]), {}))
    weights=list(await session.scalars(select(BodyMeasurement.weight_kg).where(BodyMeasurement.user_id==user.id,
                       BodyMeasurement.weight_kg.is_not(None),BodyMeasurement.measured_on>=start,BodyMeasurement.measured_on<=end)
                       .order_by(BodyMeasurement.measured_on)))
    return summarize(rows,streak(days,end),weights)


async def make_media(session,user,end,skin,motion,resolved_theme=None):
    from backend.bot.week_poster import render_week
    values=await week_metrics(session,user,end)
    # Avoid an unbounded CPU queue. Motion gracefully becomes static under contention.
    theme=resolved_theme or (user.theme if user.theme in ("dark","green","light") else "dark")
    if _render_slots.locked():
        raise HTTPException(429,"Постеры готовятся, попробуй ещё раз через несколько секунд")
    async with _render_slots:
        if motion and not _motion_lock.locked():
            async with _motion_lock:
                data,fmt=await asyncio.to_thread(render_week,values,theme,user.accent,skin,True)
        else:
            data,fmt=await asyncio.to_thread(render_week,values,theme,user.accent,skin,False)
    return data,fmt,values


def _prune():
    now=time.monotonic()
    for token,(created,*_) in list(_media.items()):
        if now-created>=TTL:
            _media.pop(token,None)


def remember(owner:int,data:bytes,fmt:str,kind:str="week")->str:
    """Call only after an explicit share/native-save POST. Token is a short-lived bearer capability."""
    _prune()
    # At most one exported media token per owner; bounded cache across users.
    for token,(_,uid,*_) in list(_media.items()):
        if uid==owner:
            _media.pop(token,None)
    while len(_media)>=MAX_MEDIA:
        _media.popitem(last=False)
    token=secrets.token_urlsafe(24)
    _media[token]=(time.monotonic(),owner,fmt,data) if kind=="week" else (time.monotonic(),owner,fmt,data,kind)
    asyncio.get_running_loop().call_later(TTL,_media.pop,token,None)
    return f"/api/story/{kind}/{token}.{fmt}"


def retrieve(token:str,fmt:str,kind:str="week"):
    _prune()
    item=_media.get(token)
    if not item or item[2]!=fmt or (item[4] if len(item)>4 else "week")!=kind:
        raise HTTPException(404,"Файл истёк, создай итоги ещё раз")
    return item[1],item[3]


def forget_week_posters(owner:int):
    for token,(_,uid,*_) in list(_media.items()):
        if owner==uid:
            _media.pop(token,None)


def response(data:bytes,fmt:str,download:bool=False,kind:str="week")->Response:
    headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer",
             "X-Content-Type-Options":"nosniff"}
    if download:
        headers.update({"Content-Disposition":f'attachment; filename="nextly-{kind}.{fmt}"',
                        "Access-Control-Allow-Origin":"https://web.telegram.org"})
    return Response(data,media_type="video/mp4" if fmt=="mp4" else "image/png",headers=headers)
