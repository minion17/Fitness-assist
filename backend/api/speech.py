import asyncio
import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from backend.api.deps import telegram_user
from backend.core import speech
from backend.core.config import settings

router = APIRouter(prefix="/api")
log = logging.getLogger(__name__)
MAX_BYTES = 1_000_000  # ~15 s of phone audio is far less


@router.post("/speech")
async def speech_to_text(file: UploadFile = File(...), tg: dict = Depends(telegram_user)):
    """Voice input: a recording from the Mini App -> its text, which the food search then reads like typed text."""
    if not settings.speech_model:
        raise HTTPException(503, "Голосовой ввод выключен")
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Слишком длинная запись. Скажи короче")
    if not data:
        raise HTTPException(422, "Пустая запись")
    try:
        text = await asyncio.to_thread(speech.transcribe, data)
    except Exception:
        log.exception("speech")
        raise HTTPException(502, "Не получилось разобрать запись. Попробуй ещё раз") from None
    return {"text": text}
