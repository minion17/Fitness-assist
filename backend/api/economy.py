"""Owner-authenticated, local-only economy preview."""
from uuid import UUID
from fastapi import APIRouter,Depends,HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from backend.api.deps import telegram_user,get_or_create_user
from backend.database.db import get_session,AsyncSession
from backend.database.models import User
from backend.database import economy as e

router=APIRouter(prefix="/api/economy")
async def owner(tg,s):
    if not e.enabled():raise HTTPException(404,"Экономика недоступна")
    u=await get_or_create_user(tg,s)
    return await e.activate(s,u.id)
@router.get("")
async def get(tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    if not e.enabled():raise HTTPException(404,"Экономика недоступна")
    u=await s.scalar(select(User).where(User.telegram_id==tg["id"]))
    # All wallet writers serialize on User. A read must not combine the
    # owner's old XP with claims/purchases committed by another transaction.
    # This read locks only the existing owner and creates no account or claim.
    u=await e.lock_owner(s,u.id) if u else None
    a=await s.get(e.RewardAccount,u.id) if u else None
    return await e.state(s,u,a) if a else {"enabled":True,"activated":False}
@router.post("/activate")
async def activate(tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,a=await owner(tg,s);await e.reconcile(s,u,a);p=await e.state(s,u,a);await s.commit();return p
@router.post("/complete-diary")
async def diary(tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,a=await owner(tg,s);d=e.today(a)
    if not await e.has_food(s,a,d):raise HTTPException(422,"Сначала добавь еду в дневник")
    r=await e.dayrow(s,a,d);r.diary_marked=True
    await e.record(s,u,a,"nutrition",d,True);p=await e.state(s,u,a);await s.commit();return p
@router.post("/plan-rest")
async def plan_rest(tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    from datetime import timedelta
    from backend.database.models import Profile
    u,a=await owner(tg,s);d=e.today(a)+timedelta(days=1)
    p=await s.get(Profile,u.id)
    if not p or not p.training_days or d.weekday() in p.training_days:
        raise HTTPException(422,"Завтра не указан день отдыха по твоему графику")
    if not await s.get(e.RewardRestPlan,(u.id,d)):s.add(e.RewardRestPlan(user_id=u.id,day=d))
    out=await e.state(s,u,a);await s.commit();return out
@router.post("/complete-rest")
async def complete_rest(tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,a=await owner(tg,s);d=e.today(a)
    plan=await s.get(e.RewardRestPlan,(u.id,d))
    if not plan:raise HTTPException(422,"День восстановления нужно запланировать заранее")
    plan.confirmed=True
    await e.record(s,u,a,"movement",d,True)
    out=await e.state(s,u,a);await s.commit();return out

@router.post("/undo-rest")
async def undo_rest(tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,a=await owner(tg,s);d=e.today(a)
    plan=await s.get(e.RewardRestPlan,(u.id,d))
    if not plan:raise HTTPException(422,"Нет запланированного восстановления")
    plan.confirmed=False
    await e.record(s,u,a,"movement",d,await e.has_workout(s,a,d),False)
    out=await e.state(s,u,a);await s.commit();return out
class PurchaseIn(BaseModel):
    code:str
    request_id:UUID
    price_version:str="v1"
@router.post("/purchase")
async def purchase(body:PurchaseIn,tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,a=await owner(tg,s)
    # A pause can leave legitimate diary/water/habit source corrections
    # unapplied to existing reward claims. Every spend or receipt replay
    # must reconcile those sources under the same owner lock before checking
    # spendable currency; a GET remains a pure snapshot.
    await e.reconcile(s,u,a)
    existing=await s.scalar(select(e.RewardPurchase).where(e.RewardPurchase.user_id==u.id,e.RewardPurchase.request_id==str(body.request_id)))
    if existing:
        if existing.code!=body.code:
            await s.commit()
            raise HTTPException(409,"Номер запроса уже использован")
    else:
        p=await e.state(s,u,a)
        item=next((x for x in p["items"] if x["code"]==body.code),None)
        if body.price_version!="v1" or not item or item["owned"] or item["price"]>p["available"]:
            # The spend failed but source reconciliation is valid. Keep it
            # committed so a subsequent read never repeats the stale balance.
            await s.commit()
            raise HTTPException(409,"Покупка недоступна")
        s.add(e.RewardPurchase(user_id=u.id,code=body.code,request_id=str(body.request_id),amount=item["price"]))
        s.add(e.RewardLedger(user_id=u.id,key="purchase:"+body.code,currency="diamonds",delta=-item["price"],revision=1,day=e.today(a)))
    p=await e.state(s,u,a);await s.commit();return p
class EquipIn(BaseModel):
    code:str|None=None
    kind:str="nick"
@router.post("/equip")
async def equip(body:EquipIn,tg:dict=Depends(telegram_user),s:AsyncSession=Depends(get_session)):
    u,a=await owner(tg,s)
    if body.code:
        item=next((x for x in (await e.state(s,u,a))["items"] if x["code"]==body.code and x["owned"]),None)
        if not item:raise HTTPException(409,"Сначала получи стиль")
        kind=item["kind"]
    else:kind=body.kind
    if kind=="theme":a.active_theme=body.code
    elif kind=="nick":u.name_style=body.code
    else:raise HTTPException(422,"Неизвестный вид стиля")
    p=await e.state(s,u,a);await s.commit();return p
