"""Private preview economy. All changes serialize on the owner row, in the source transaction."""
from collections import Counter
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo
from sqlalchemy import Boolean, CheckConstraint, Date, ForeignKey, Integer, JSON, String, UniqueConstraint, select, func
from sqlalchemy.orm import Mapped, mapped_column
from backend.database.db import Base
from backend.database.models import User, Purchase, FoodLog, Habit, HabitCheck, Profile, WaterIntake, WorkoutLog, WorkoutSet
from backend.core.config import settings
from backend.core import clock
from backend.core.gamification import STYLES, level_progress, MIN_WORKOUT_SETS, MIN_WORKOUT_MINUTES
from urllib.parse import urlparse

DOMAINS={"movement":30,"nutrition":15,"water":10,"habits":15,"sleep":10}
ITEMS={**{k:(title,"nick",price//20) for k,(title,price,_) in STYLES.items()},
       "aurora_nick":("Северное сияние","nick",20),"rose_nick":("Розовый кварц","nick",40),
       "violet_theme":("Аметист","theme",40),"gold_theme":("Золотой час","theme",90)}

def preview_allowed():
    u=urlparse(settings.database_url)
    return u.hostname in ('127.0.0.1','localhost','::1') and u.path.endswith(('_xp_test','_xp_preview'))
def enabled():
    return bool(settings.economy_v2 and preview_allowed())

class RewardAccount(Base):
    __tablename__="reward_accounts"
    user_id:Mapped[int]=mapped_column(ForeignKey("users.id",ondelete="CASCADE"),primary_key=True)
    base_xp:Mapped[int]=mapped_column(Integer)
    base_level:Mapped[int]=mapped_column(Integer)
    tz:Mapped[str]=mapped_column(String(64))
    epoch:Mapped[date]=mapped_column(Date)
    legacy_items:Mapped[list]=mapped_column(JSON)
    active_theme:Mapped[str|None]=mapped_column(String(32))
class RewardDay(Base):
    __tablename__="reward_days"
    user_id:Mapped[int]=mapped_column(ForeignKey("reward_accounts.user_id",ondelete="CASCADE"),primary_key=True)
    day:Mapped[date]=mapped_column(Date,primary_key=True)
    water_target:Mapped[int|None]=mapped_column(Integer)
    habit_ids:Mapped[list|None]=mapped_column(JSON)
    diary_marked:Mapped[bool]=mapped_column(Boolean,default=False)
class RewardRestPlan(Base):
    """Explicit self-reported recovery on a rest day declared before that day starts."""
    __tablename__="reward_rest_plans"
    user_id:Mapped[int]=mapped_column(ForeignKey("reward_accounts.user_id",ondelete="CASCADE"),primary_key=True)
    day:Mapped[date]=mapped_column(Date,primary_key=True)
    confirmed:Mapped[bool]=mapped_column(Boolean,default=False)
class RewardClaim(Base):
    __tablename__="reward_claims"
    user_id:Mapped[int]=mapped_column(ForeignKey("reward_accounts.user_id",ondelete="CASCADE"),primary_key=True)
    key:Mapped[str]=mapped_column(String(100),primary_key=True)
    currency:Mapped[str]=mapped_column(String(8))
    amount:Mapped[int]=mapped_column(Integer)
    day:Mapped[date]=mapped_column(Date)
    due:Mapped[date]=mapped_column(Date)
    active:Mapped[bool]=mapped_column(Boolean,default=True)
    revision:Mapped[int]=mapped_column(Integer,default=1)
    __table_args__=(CheckConstraint("amount > 0 AND revision > 0"),CheckConstraint("currency IN ('xp','diamonds')"),)
class RewardLedger(Base):
    __tablename__="reward_ledger"
    id:Mapped[int]=mapped_column(primary_key=True)
    user_id:Mapped[int]=mapped_column(ForeignKey("reward_accounts.user_id",ondelete="CASCADE"),index=True)
    key:Mapped[str]=mapped_column(String(100))
    currency:Mapped[str]=mapped_column(String(8))
    delta:Mapped[int]=mapped_column(Integer)
    revision:Mapped[int]=mapped_column(Integer)
    day:Mapped[date]=mapped_column(Date)
    __table_args__=(UniqueConstraint("user_id","key","revision"),CheckConstraint("delta <> 0"),)
class RewardPurchase(Base):
    __tablename__="reward_purchases"
    user_id:Mapped[int]=mapped_column(ForeignKey("reward_accounts.user_id",ondelete="CASCADE"),primary_key=True)
    code:Mapped[str]=mapped_column(String(32),primary_key=True)
    request_id:Mapped[str]=mapped_column(String(36))
    amount:Mapped[int]=mapped_column(Integer)
    __table_args__=(UniqueConstraint("user_id","request_id"),CheckConstraint("amount > 0"),)

async def managed(s,uid):
    return enabled() or await s.get(RewardAccount,uid) is not None
async def lock_owner(s,uid):
    return await s.scalar(select(User).where(User.id==uid).with_for_update().execution_options(populate_existing=True))
async def lock_if_managed(s,uid):
    if await managed(s,uid): await lock_owner(s,uid)
def today(a): return clock.now().astimezone(ZoneInfo(a.tz)).date()
def day_at(a,at): return at.astimezone(ZoneInfo(a.tz)).date()

async def claim(s,a,key,currency,amount,day,due,wanted,allow_new=True):
    c=await s.get(RewardClaim,(a.user_id,key))
    if c is None:
        if not wanted or not allow_new:return 0
        c=RewardClaim(user_id=a.user_id,key=key,currency=currency,amount=amount,day=day,due=due,active=True,revision=1)
        s.add(c);delta=amount
    elif c.active==wanted:return 0
    else:
        c.active=wanted;c.revision+=1;delta=c.amount if wanted else -c.amount
        if wanted:c.due=max(c.due,due)
    s.add(RewardLedger(user_id=a.user_id,key=key,currency=currency,delta=delta,revision=c.revision,day=today(a)))
    await s.flush()
    return delta

async def activate(s,uid):
    u=await lock_owner(s,uid)
    a=await s.get(RewardAccount,uid)
    if a:return u,a
    xp=max(0,u.xp);lvl=max(u.level,level_progress(xp)["level"])
    owned=set(await s.scalars(select(Purchase.code).where(Purchase.user_id==uid)))
    owned={x for x in owned if x in STYLES}|{x for x,(_,_,l) in STYLES.items() if lvl>=l}
    if u.name_style in STYLES:owned.add(u.name_style)
    zone=u.device_tz if clock.valid(u.device_tz) else "UTC"
    d=clock.now().astimezone(ZoneInfo(zone)).date()
    a=RewardAccount(user_id=uid,base_xp=xp,base_level=lvl,tz=zone,epoch=d,legacy_items=sorted(owned))
    s.add(a);await s.flush()
    amount=min(200,max(0,(xp-u.xp_spent)//20)) if xp or u.xp_spent or owned else 5
    if amount:await claim(s,a,"migration","diamonds",amount,d,d,True)
    u.level=lvl
    return u,a

async def claims(s,a):
    await s.flush()
    return list(await s.scalars(select(RewardClaim).where(RewardClaim.user_id==a.user_id)))
async def refresh(s,u,a):
    cs=await claims(s,a);d=today(a)
    counts=Counter(c.day for c in cs if c.currency=="xp" and c.active)
    qualified=sorted(x for x,n in counts.items() if n>=2)
    eligible=sorted(counts)
    u.xp=a.base_xp+sum(c.amount for c in cs if c.currency=="xp" and c.active)
    u.level=max(a.base_level,level_progress(u.xp)["level"])
    desired={}
    def add(key,amount,day,due):desired[key]=(amount,day,due)
    for x in qualified:add(f"daily:{x}",2,x,x+timedelta(days=2))
    for span in (14,30):
        periods=Counter((x-a.epoch).days//span for x in qualified)
        for i,n in periods.items():
            start=a.epoch+timedelta(days=span*i);end=start+timedelta(days=span-1)
            if span==14:
                members=[x for x in qualified if start<=x<=end]
                for threshold in (3,6):
                    if n>=threshold:
                        x=members[threshold-1];add(f"cycle:{i}:{threshold}",8,x,x+timedelta(days=2))
            elif n>=12 and d>end:add(f"month:{i}",15,end,end+timedelta(days=2))
    for n,amount in ((7,5),(30,10),(90,15),(180,20),(365,30),(730,40),(1000,50)):
        if len(eligible)>=n:
            x=eligible[n-1];add(f"lifetime:{n}",amount,x,x+timedelta(days=2))
    for lv in range(5,u.level+1,5):
        if lv>a.base_level:add(f"level:{lv}",6,d,d+timedelta(days=2))
    existing={c.key:c for c in cs if c.currency=="diamonds" and c.key.startswith(("daily:","cycle:","month:","lifetime:","level:"))}
    # Academy owns independent one-time course claims. Daily reconciliation must never reverse them.
    for key,c in existing.items():
        if key not in desired:await claim(s,a,key,"diamonds",c.amount,c.day,c.due,False)
    for key,(amount,x,due) in desired.items():
        c=existing.get(key)
        if c and c.active and key.startswith(("cycle:","lifetime:")) and due>c.due:
            c.due=due  # evidence date shifted after a correction; never release earlier
        await claim(s,a,key,"diamonds",amount,x,(max(d+timedelta(days=2),due) if c and not c.active else due),True)
async def record(s,u,a,domain,d,wanted,allow_new=True):
    delta=await claim(s,a,f"xp:{domain}:{d}","xp",DOMAINS[domain],d,d,wanted,allow_new and d==today(a) and d>=a.epoch)
    await refresh(s,u,a)
    return max(0,delta),max(0,-delta)
async def dayrow(s,a,d):
    r=await s.get(RewardDay,(a.user_id,d))
    if not r:r=RewardDay(user_id=a.user_id,day=d);s.add(r);await s.flush()
    return r
async def water(s,uid,d,ml,goal,allow_new=True):
    if not enabled():return 0,0
    u,a=await activate(s,uid)
    if d<a.epoch:return 0,0
    r=await dayrow(s,a,d)
    if r.water_target is None:r.water_target=goal
    return await record(s,u,a,"water",d,ml>=r.water_target,allow_new)
async def habits(s,uid,d,allow):
    if not enabled():return 0,0
    u,a=await activate(s,uid)
    if d<a.epoch:return 0,0
    r=await s.get(RewardDay,(uid,d))
    if not r or r.habit_ids is None:
        if not allow or d!=today(a):return 0,0
        r=await dayrow(s,a,d)
        r.habit_ids=list(await s.scalars(select(Habit.id).where(Habit.user_id==uid,Habit.archived.is_(False))))
    checked=set(await s.scalars(select(HabitCheck.habit_id).where(HabitCheck.user_id==uid,HabitCheck.day==d)))
    wanted=bool(r.habit_ids) and set(r.habit_ids)<=checked
    return await record(s,u,a,"habits",d,wanted,allow_new=allow)
async def sleep(s,uid,d):
    if enabled():
        u,a=await activate(s,uid)
        await record(s,u,a,"sleep",d,True)
async def has_workout(s,a,d):
    z=ZoneInfo(a.tz);start=datetime.combine(d,time.min,z);end=datetime.combine(d+timedelta(days=1),time.min,z)
    rows=await s.execute(select(WorkoutLog.started_at,WorkoutLog.completed_at,func.count(WorkoutSet.id))
      .join(WorkoutSet,WorkoutLog.id==WorkoutSet.workout_log_id)
      .where(WorkoutLog.user_id==a.user_id,WorkoutLog.completed_at>=start,WorkoutLog.completed_at<end)
      .group_by(WorkoutLog.id))
    return any(n>=MIN_WORKOUT_SETS and (done-started).total_seconds()>=MIN_WORKOUT_MINUTES*60 for started,done,n in rows)
async def movement(s,uid,at):
    if not enabled():return 0
    u,a=await activate(s,uid)
    return (await record(s,u,a,"movement",day_at(a,at),True))[0]
async def has_food(s,a,d):
    z=ZoneInfo(a.tz);start=datetime.combine(d,time.min,z);end=datetime.combine(d+timedelta(days=1),time.min,z)
    return bool(await s.scalar(select(FoodLog.id).where(FoodLog.user_id==a.user_id,FoodLog.logged_at>=start,FoodLog.logged_at<end,FoodLog.amount_g>0).limit(1)))
async def nutrition(s,uid):
    if not enabled():return
    u,a=await activate(s,uid);await s.flush()
    for r in list(await s.scalars(select(RewardDay).where(RewardDay.user_id==uid,RewardDay.diary_marked.is_(True)))):
        await record(s,u,a,"nutrition",r.day,await has_food(s,a,r.day))
async def reconcile(s,u,a):
    """Repair existing source claims after a preview pause; never reward backfills."""
    cs=await claims(s,a)
    days={r.day:r for r in await s.scalars(select(RewardDay).where(RewardDay.user_id==a.user_id))}
    water_by_day=dict((await s.execute(select(WaterIntake.day,WaterIntake.ml).where(WaterIntake.user_id==a.user_id))).all())
    checks={}
    for d,h in await s.execute(select(HabitCheck.day,HabitCheck.habit_id).where(HabitCheck.user_id==a.user_id)):
        checks.setdefault(d,set()).add(h)
    for c in cs:
        if c.currency!="xp":continue
        domain=c.key.split(":")[1];r=days.get(c.day)
        if domain=="water" and r and r.water_target is not None:
            wanted=water_by_day.get(c.day,0)>=r.water_target
        elif domain=="habits" and r and r.habit_ids is not None:
            wanted=bool(r.habit_ids) and set(r.habit_ids)<=checks.get(c.day,set())
        elif domain=="nutrition":
            wanted=bool(r and r.diary_marked and await has_food(s,a,c.day))
        else:continue
        await claim(s,a,c.key,"xp",c.amount,c.day,c.due,wanted,False)
    await refresh(s,u,a)
async def state(s,u,a):
    cs=await claims(s,a);d=today(a)
    ps=list(await s.scalars(select(RewardPurchase).where(RewardPurchase.user_id==u.id)))
    owned=set(a.legacy_items)|{p.code for p in ps}
    active=[c for c in cs if c.active];spend=sum(p.amount for p in ps)
    balance=sum(c.amount for c in active if c.currency=="diamonds" and c.due<=d)-spend
    todays={c.key for c in active if c.currency=="xp" and c.day==d}
    profile=await s.get(Profile,u.id)
    tomorrow=d+timedelta(days=1)
    planned_today=await s.get(RewardRestPlan,(u.id,d))
    planned_tomorrow=await s.get(RewardRestPlan,(u.id,tomorrow))
    rest_can_plan=bool(profile and profile.training_days and tomorrow.weekday() not in profile.training_days)
    return {"enabled":True,**level_progress(u.xp),"level":u.level,"available":max(balance,0),"debt":max(-balance,0),
            "pending":sum(c.amount for c in active if c.currency=="diamonds" and c.due>d),
            "today_xp":sum(c.amount for c in active if c.currency=="xp" and c.day==d),
            "day":d.isoformat(),"epoch":a.epoch.isoformat(),"timezone":a.tz,
            "rest_can_plan":rest_can_plan,"rest_planned_tomorrow":bool(planned_tomorrow),"rest_pending_today":bool(planned_today and not planned_today.confirmed),"rest_completed_today":bool(planned_today and planned_today.confirmed),
            "domains":[{"code":k,"xp":v,"done":f"xp:{k}:{d}" in todays} for k,v in DOMAINS.items()],
            "items":[{"code":k,"title":title,"kind":kind,"price":price,"owned":k in owned} for k,(title,kind,price) in ITEMS.items()],
            "active_nick":u.name_style,"active_theme":a.active_theme,"price_version":"v1",
            "qualified_14":sum(1 for x,n in Counter(c.day for c in active if c.currency=="xp").items() if n>=2 and (x-a.epoch).days//14==(d-a.epoch).days//14)}
