from backend.core import speech
from conftest import new_user_headers


def test_voice_recording_becomes_search_text(client, monkeypatch):
    heard = []
    monkeypatch.setattr(speech, "transcribe", lambda data: heard.append(data) or "Гречка 150 и курица 200.")
    h = new_user_headers()
    r = client.post("/api/speech", headers=h, files={"file": ("voice", b"\x1aE\xdf\xa3 fake webm", "audio/webm")})
    assert r.status_code == 200 and r.json() == {"text": "Гречка 150 и курица 200."} and heard == [b"\x1aE\xdf\xa3 fake webm"]
    assert client.post("/api/speech", headers=h, files={"file": ("voice", b"x" * 1_000_001, "audio/webm")}).status_code == 413
    assert client.post("/api/speech", files={"file": ("voice", b"x", "audio/webm")}).status_code == 401  # only for our users

    def broken(data):
        raise RuntimeError("bad audio")
    monkeypatch.setattr(speech, "transcribe", broken)
    r = client.post("/api/speech", headers=h, files={"file": ("voice", b"x", "audio/webm")})
    assert r.status_code == 502 and "Попробуй ещё раз" in r.json()["detail"]
