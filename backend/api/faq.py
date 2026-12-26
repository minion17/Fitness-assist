"""The ready answers to common questions (the same content/faq/faq.json the bot answers from), for the Mini App's «Частые вопросы»."""
from fastapi import APIRouter, Depends

from backend.api import faq_personal
from backend.api.deps import get_or_create_user, telegram_user
from backend.bot import faq
from backend.database.db import AsyncSession, get_session

router = APIRouter(prefix="/api")


@router.get("/faq")
async def get_faq(tg: dict = Depends(telegram_user), session: AsyncSession = Depends(get_session)):
    person = await faq_personal.load(session, await get_or_create_user(tg, session))
    return {"topics": faq.data()["topics"], "has_profile": person is not None,
            "items": [{**{k: i[k] for k in ("id", "topic", "q", "a", "src", "src_url") if k in i}, "mine": faq_personal.line(i["id"], person)} for i in faq.shown()]}
