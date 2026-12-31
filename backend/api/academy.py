"""Free, private local Academy preview. Server grades and grants rewards."""
from datetime import timedelta
from random import SystemRandom
from typing import Literal
from uuid import UUID,uuid4
from fastapi import APIRouter,Depends,HTTPException
from pydantic import BaseModel,ConfigDict,Field
from sqlalchemy import select
from backend.api.deps import telegram_user,get_or_create_user
from backend.core import academy_content as content,academy_guides as guides,clock
from backend.database.db import get_session,AsyncSession
from backend.database import academy as a,economy as e

router=APIRouter(prefix="/api/academy")
rng=SystemRandom()
Mode=Literal["standard","gentle"]

def gate():
    if not a.enabled():raise HTTPException(404,"Академия недоступна")

def lesson(id):
    obj=content.LESSONS.get(id)
    if not obj:raise HTTPException(404,"Урок не найден")
    return obj

def valid_mode(course_id,mode):
    if mode=="gentle" and course_id!="nutrition":raise HTTPException(422,"Режим доступен только в курсе питания")

async def owner(tg,s,*,write=False):
    gate()
    u=await get_or_create_user(tg,s)
    if write:return await e.activate(s,u.id)
    return u,None

@router.get("")
async def get(tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,_=await owner(tg,s);return await a.progress(s,u.id)

@router.get("/guides/{course_id}")
async def get_guide(course_id:str,mode:Mode="standard",tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    await owner(tg,s)
    if course_id not in guides.GUIDES:raise HTTPException(404,"Материал не найден")
    valid_mode(course_id,mode)
    return guides.public_guide(course_id,mode)

@router.get("/lessons/{lesson_id}")
async def get_lesson(lesson_id:str,mode:Mode="standard",tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,_=await owner(tg,s);obj=lesson(lesson_id);valid_mode(obj["course_id"],mode)
    variant=content.lesson_mode(obj,mode)
    return {"id":lesson_id,"course_id":obj["course_id"],"title":obj["title"],"mode":mode,"version":content.VERSION,
            **{k:variant[k] for k in ("scene","principle","example","exercise","sources")},
            "questions":[content.public_question(i) for i in variant["questions"]],
            "review_questions":[content.public_question(i) for i in variant["review_questions"]]}

class PracticeIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    mode:Mode="standard"
    answers:dict[str,str]=Field(max_length=5)

class ExamIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    course_id:str=Field(max_length=32)
    mode:Mode="standard"
    guide:bool=False

class SubmitIn(BaseModel):
    model_config=ConfigDict(extra="forbid")
    answers:dict[str,str]=Field(max_length=5)

def grade(ids,answers):
    try:return content.assess(ids,answers)
    except ValueError as err:raise HTTPException(422,str(err)) from err

@router.post("/lessons/{lesson_id}/practice")
async def practice(lesson_id:str,body:PracticeIn,tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,account=await owner(tg,s,write=True)
    obj=lesson(lesson_id);valid_mode(obj["course_id"],body.mode)
    ids=content.lesson_mode(obj,body.mode)["questions"]
    score,safe,feedback=grade(ids,body.answers)
    passed=score==len(ids) and safe
    if passed: await a.mark_mastery(s,u.id,lesson_id,body.mode)
    state=await a.progress(s,u.id)
    await s.commit()
    return {"passed":passed,"score":score,"total":len(ids),"feedback":feedback,"state":state}

def public_attempt(attempt):
    return {"attempt_id":attempt.id,"course_id":attempt.course_id,"mode":attempt.mode,"version":attempt.version,"questions":[content.public_question(item["id"],item["options"]) for item in attempt.questions]}

@router.post("/exams/start")
async def start(body:ExamIn,tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,account=await owner(tg,s,write=True)
    if body.course_id not in content.COURSES:raise HTTPException(404,"Курс не найден")
    valid_mode(body.course_id,body.mode)
    state=await a.progress(s,u.id);course=next(c for c in state["courses"] if c["id"]==body.course_id)
    if body.guide:
        if body.course_id not in guides.GUIDES:raise HTTPException(404,"Материал не найден")
    elif not course["exam_available"]:raise HTTPException(409,"Сначала пройди пять уроков курса")
    previous=list(await s.scalars(select(a.AcademyExam).where(a.AcademyExam.user_id==u.id,a.AcademyExam.course_id==body.course_id).order_by(a.AcademyExam.started_at.desc(),a.AcademyExam.id.desc())))
    for old in previous:
        if old.status=="active" and old.version==content.VERSION and old.mode==body.mode and bool(old.questions and old.questions[0]["id"].startswith("guide:"))==body.guide:
            out=public_attempt(old);await s.commit();return out
    for old in previous:
        if old.status=="active":old.status="replaced"
    qs=[]
    if body.guide:
        ids=guides.exam_ids(body.course_id,body.mode,len(previous))
    else:
        ids=[]
        for l in content.lessons_in(body.course_id):
            choices=content.lesson_mode(l,body.mode)["exam_questions"]
            ids.append(choices[len(previous)%len(choices)])
    for qid in ids:
        item=content.question(qid)
        opts=list(item["options"]);rng.shuffle(opts)
        qs.append({"id":item["id"],"options":opts})
    rng.shuffle(qs)
    attempt=a.AcademyExam(id=str(uuid4()),user_id=u.id,course_id=body.course_id,version=content.VERSION,mode=body.mode,status="active",questions=qs,started_at=clock.now())
    s.add(attempt);await s.flush()
    out=public_attempt(attempt);await s.commit();return out

@router.post("/exams/{attempt_id}/submit")
async def submit(attempt_id:UUID,body:SubmitIn,tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,account=await owner(tg,s,write=True)
    attempt=await s.scalar(select(a.AcademyExam).where(a.AcademyExam.id==str(attempt_id),a.AcademyExam.user_id==u.id))
    if not attempt:raise HTTPException(404,"Попытка не найдена")
    if attempt.status=="submitted":
        if attempt.answers!=body.answers:raise HTTPException(409,"Попытка уже проверена")
        result=attempt.result
    else:
        if attempt.status!="active" or attempt.version!=content.VERSION:
            raise HTTPException(409,"Версия экзамена изменилась. Открой новую попытку.")
        ids=[q["id"] for q in attempt.questions]
        score,safe,feedback=grade(ids,body.answers)
        passed=score>=4 and len(ids)==5 and safe
        awarded=0
        if passed and not await s.get(a.AcademyCompletion,(u.id,attempt.course_id)):
            day=e.today(account);key=f"academy:{attempt.course_id}"
            s.add(a.AcademyCompletion(user_id=u.id,course_id=attempt.course_id,version=content.VERSION,passed_on=day,exam_id=attempt.id,claim_key=key))
            awarded=await e.claim(s,account,key,"diamonds",5,day,day+timedelta(days=2),True)
        result={"score":score,"total":len(ids),"passed":passed,"safety_passed":safe,"feedback":feedback,"awarded":awarded,"course_id":attempt.course_id}
        attempt.answers=dict(body.answers);attempt.result=result;attempt.status="submitted";attempt.submitted_at=clock.now()
    await s.flush()
    state=await a.progress(s,u.id)
    wallet=await e.state(s,u,account);await s.commit()
    return {**result,"state":state,"economy":wallet}

@router.get("/reviews")
async def reviews(tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,_=await owner(tg,s);state=await a.progress(s,u.id);return {"due":state["due"]}

@router.post("/reviews/{lesson_id}/complete")
async def review(lesson_id:str,body:PracticeIn,tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,account=await owner(tg,s,write=True)
    obj=lesson(lesson_id);valid_mode(obj["course_id"],body.mode)
    ids=content.lesson_mode(obj,body.mode)["review_questions"];score,safe,feedback=grade(ids,body.answers)
    passed=score==len(ids) and safe
    if passed and not await a.complete_review(s,u.id,lesson_id,body.mode):
        raise HTTPException(409,"Повторение пока не требуется")
    state=await a.progress(s,u.id);await s.commit()
    return {"passed":passed,"score":score,"total":len(ids),"feedback":feedback,"state":state}
