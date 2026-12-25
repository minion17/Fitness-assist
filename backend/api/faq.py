"""The ready answers to common questions (the same content/faq/faq.json the bot answers from), for the Mini App's «Частые вопросы»."""
from fastapi import APIRouter, Depends

from backend.api.deps import telegram_user
from backend.bot import faq

router = APIRouter(prefix="/api")


@router.get("/faq")
async def get_faq(tg: dict = Depends(telegram_user)):
    return {"topics": faq.data()["topics"], "items": [{k: i[k] for k in ("id", "topic", "q", "a", "src") if k in i} for i in faq.shown()]}
