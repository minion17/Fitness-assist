"""Private learning state. All Academy mutations are serialized on the account owner."""
from datetime import date, datetime, timedelta
from sqlalchemy import Date, DateTime, ForeignKey, Integer, JSON, String, select
from sqlalchemy.orm import Mapped, mapped_column
from backend.core import academy_content as content, clock
from backend.core.config import settings
from backend.database.db import Base
from backend.database import economy

class AcademyMastery(Base):
    __tablename__="academy_mastery"
    user_id:Mapped[int]=mapped_column(ForeignKey("users.id",ondelete="CASCADE"),primary_key=True)
    lesson_id:Mapped[str]=mapped_column(String(80),primary_key=True)
    version:Mapped[str]=mapped_column(String(32))
    mastered_on:Mapped[date]=mapped_column(Date)
    mode:Mapped[str]=mapped_column(String(12))
    last_review_on:Mapped[date|None]=mapped_column(Date)
    review_stage:Mapped[int]=mapped_column(Integer,default=0)
    next_review_on:Mapped[date|None]=mapped_column(Date)

class AcademyExam(Base):
    __tablename__="academy_exams"
    id:Mapped[str]=mapped_column(String(36),primary_key=True)
    user_id:Mapped[int]=mapped_column(ForeignKey("users.id",ondelete="CASCADE"),index=True)
    course_id:Mapped[str]=mapped_column(String(32))
    version:Mapped[str]=mapped_column(String(32))
    mode:Mapped[str]=mapped_column(String(12))
    status:Mapped[str]=mapped_column(String(16))
    questions:Mapped[list]=mapped_column(JSON)
    answers:Mapped[dict|None]=mapped_column(JSON)
    result:Mapped[dict|None]=mapped_column(JSON)
    started_at:Mapped[datetime]=mapped_column(DateTime(timezone=True))
    submitted_at:Mapped[datetime|None]=mapped_column(DateTime(timezone=True))

class AcademyCompletion(Base):
    __tablename__="academy_completions"
    user_id:Mapped[int]=mapped_column(ForeignKey("users.id",ondelete="CASCADE"),primary_key=True)
    course_id:Mapped[str]=mapped_column(String(32),primary_key=True)
    version:Mapped[str]=mapped_column(String(32))
    passed_on:Mapped[date]=mapped_column(Date)
    exam_id:Mapped[str]=mapped_column(String(36))
    claim_key:Mapped[str]=mapped_column(String(100))

def enabled():
    return bool(settings.academy_preview and economy.enabled())

async def academy_day(s,user_id):
    account=await s.get(economy.RewardAccount,user_id)
    return economy.today(account) if account else clock.today()

async def progress(s,uid):
    mastery={m.lesson_id:m for m in await s.scalars(select(AcademyMastery).where(AcademyMastery.user_id==uid))}
    completed={c.course_id:c for c in await s.scalars(select(AcademyCompletion).where(AcademyCompletion.user_id==uid))}
    d=await academy_day(s,uid)
    courses=[]
    due=[]
    for cid, meta in content.COURSES.items():
        items=[]
        for l in content.lessons_in(cid):
            m=mastery.get(l["id"])
            due_now=bool(m and m.next_review_on and m.next_review_on<=d)
            item={"id":l["id"],"title":l["title"],"mastered":bool(m),"review_due":due_now}
            if due_now:
                due.append({**item,"course_id":cid,"mode":m.mode})
            items.append(item)
        done=cid in completed
        courses.append({"id":cid,**meta,"lessons":items,"mastered_count":sum(i["mastered"] for i in items),"badge_earned":done,"exam_available":all(i["mastered"] for i in items),"reward":5,"completed_on":completed[cid].passed_on.isoformat() if done else None})
    return {"enabled":True,"version":content.VERSION,"review_status":content.REVIEW_STATUS,"courses":courses,"completed_count":sum(c["badge_earned"] for c in courses),"all_badges":len(courses)==3 and all(c["badge_earned"] for c in courses),"due":due}

async def mark_mastery(s,uid,lesson_id,mode):
    d=await academy_day(s,uid)
    m=await s.get(AcademyMastery,(uid,lesson_id))
    if m is None:
        m=AcademyMastery(user_id=uid,lesson_id=lesson_id,version=content.VERSION,mastered_on=d,mode=mode,next_review_on=d+timedelta(days=1),review_stage=0)
        s.add(m)
    else:
        m.version=content.VERSION;m.mode=mode
    await s.flush()

async def complete_review(s,uid,lesson_id,mode):
    d=await academy_day(s,uid)
    m=await s.get(AcademyMastery,(uid,lesson_id))
    if not m or not m.next_review_on or m.next_review_on>d:
        return False
    m.last_review_on=d;m.mode=mode;m.version=content.VERSION;m.review_stage+=1
    # Spaced optional reviews at D+1/D+3/D+7. Delayed users never owe backlogs.
    m.next_review_on=max(d+timedelta(days=1),m.mastered_on+timedelta(days=(3,7)[m.review_stage-1])) if m.review_stage<=2 else None
    await s.flush()
    return True

async def export_rows(s,uid):
    """Export all own education records, including historical attempts; no other users."""
    out={}
    for key,model in [("mastery",AcademyMastery),("exams",AcademyExam),("completions",AcademyCompletion)]:
        rows=await s.scalars(select(model).where(model.user_id==uid))
        out[key]=[{c.key:getattr(row,c.key) for c in model.__table__.columns if c.key!="user_id"} for row in rows]
    return out
