"""The image proxy only serves committed source-library photos, not arbitrary IDs."""
import asyncio

import pytest
from fastapi import HTTPException


def test_unknown_photo_ids_are_rejected_without_network_or_locks(tmp_path, monkeypatch):
    from backend.api import library

    class NoNetwork:
        def __init__(self, *args, **kwargs):
            raise AssertionError("unknown exercise ID must not call GitHub")

    monkeypatch.setattr(library, "CACHE", tmp_path)
    monkeypatch.setattr(library.httpx, "AsyncClient", NoNetwork)
    before = len(library._locks)
    for folder in ("valid_looking_nonexistent", "A" * 90, "Kettlebell_Halo"):
        with pytest.raises(HTTPException) as exc:
            asyncio.run(library.exercise_image(folder, 0))
        assert exc.value.status_code == 404
    assert len(library._locks) == before
    assert not list(tmp_path.iterdir())


def test_known_cached_photo_still_served(tmp_path, monkeypatch):
    from backend.api import library

    folder = "3_4_Sit-Up"
    filename = "0-still.webp" if folder in library.SHIFT else "0.webp"
    cached = tmp_path / folder / filename
    cached.parent.mkdir(parents=True)
    cached.write_bytes(b"RIFF....WEBP")
    monkeypatch.setattr(library, "CACHE", tmp_path)
    response = asyncio.run(library.exercise_image(folder, 0))
    assert response.status_code == 200 and response.body == b"RIFF....WEBP"
    assert "immutable" in response.headers["cache-control"]
