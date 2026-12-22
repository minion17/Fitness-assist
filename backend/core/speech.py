"""Speech to text on our own server (Whisper via faster-whisper): no keys, no paid API. Telegram's WebView has no
speech recognition of its own, so the Mini App records and sends the audio here; the bot sends its voice messages."""
import io
import threading

from backend.core.config import settings

PROMPT = "Гречка 150 г, курица 200 г, банан, кофе с молоком."  # nudges Whisper to digits and food words
MAX_SECONDS = 30
_lock = threading.Lock()  # one recording at a time: the CPU is shared with other services on the server
_model = None


def _load():
    global _model
    if _model is None:
        from faster_whisper import WhisperModel

        _model = WhisperModel(settings.speech_model, device="cpu", compute_type="int8", cpu_threads=2)
    return _model


def transcribe(data: bytes) -> str:
    """Russian text of a recording (webm, ogg, mp4…); blocking, run it in a thread."""
    with _lock:
        segments, _ = _load().transcribe(io.BytesIO(data), language="ru", beam_size=1, vad_filter=True, initial_prompt=PROMPT)
        return " ".join(s.text.strip() for s in segments if s.start < MAX_SECONDS).strip()
