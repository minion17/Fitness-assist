"""Telegram boundary tests: preserve the pack link, replace artwork once, retry failures."""
import asyncio
from types import SimpleNamespace

import pytest

from backend.bot import stickers
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import GetStickerSet


class PackBot:
    def __init__(self):
        self.pack = SimpleNamespace(title=stickers.title("NextlyTestBot"), stickers=[
            SimpleNamespace(emoji=emoji, file_id=f"{key}-static", is_video=False)
            for key, emoji in stickers.EMOJI.items()
        ])
        self.replacements = []
        self.fail = False

    async def get_me(self):
        return SimpleNamespace(username="NextlyTestBot")

    async def get_sticker_set(self, name):
        assert name == "nextly_by_NextlyTestBot"
        return self.pack

    async def replace_sticker_in_set(self, *, user_id, name, old_sticker, sticker):
        assert user_id == 123
        assert name == "nextly_by_NextlyTestBot"
        assert sticker.format == "video"
        assert sticker.sticker.path.name == "happy.webm"
        self.replacements.append(old_sticker)
        if self.fail:
            raise RuntimeError("temporary Telegram outage")
        for item in self.pack.stickers:
            if item.file_id == old_sticker:
                item.file_id = f"happy-video-{len(self.replacements)}"
                item.is_video = True


@pytest.fixture
def artwork(tmp_path, monkeypatch):
    monkeypatch.setattr(stickers, "DIR", tmp_path)
    monkeypatch.setattr(stickers, "STAMP", tmp_path / ".sticker_pack", raising=False)
    monkeypatch.setattr(stickers.alerts, "admin_ids", lambda: [123])
    monkeypatch.setattr(stickers, "_ids", {})
    monkeypatch.setattr(stickers, "_name", "")
    (tmp_path / "happy.webm").write_bytes(b"video artwork v1")
    return tmp_path


def test_existing_pack_upgrades_to_video_without_changing_its_link(artwork):
    bot = PackBot()
    asyncio.run(stickers.ensure(bot))
    assert bot.replacements == ["happy-static"]
    assert stickers._ids["happy"] == "happy-video-1"
    assert stickers._ids["rest"] == "rest-static"
    assert stickers.link() == "https://t.me/addstickers/nextly_by_NextlyTestBot"


def test_only_changed_video_is_uploaded_again(artwork):
    bot = PackBot()
    asyncio.run(stickers.ensure(bot))
    asyncio.run(stickers.ensure(bot))
    assert len(bot.replacements) == 1
    (artwork / "happy.webm").write_bytes(b"video artwork v2")
    asyncio.run(stickers.ensure(bot))
    assert len(bot.replacements) == 2


def test_failed_upgrade_keeps_existing_sticker_and_retries_next_start(artwork):
    bot = PackBot()
    bot.fail = True
    asyncio.run(stickers.ensure(bot))
    assert stickers._ids["happy"] == "happy-static"
    assert stickers.link()
    bot.fail = False
    asyncio.run(stickers.ensure(bot))
    assert stickers._ids["happy"] == "happy-video-2"


def test_no_owner_keeps_existing_pack_usable(artwork, monkeypatch):
    monkeypatch.setattr(stickers.alerts, "admin_ids", lambda: [])
    bot = PackBot()
    asyncio.run(stickers.ensure(bot))
    assert bot.replacements == []
    assert stickers._ids["happy"] == "happy-static"


def test_new_pack_uses_video_immediately_without_uploading_it_twice(artwork):
    class NewBot(PackBot):
        created = False

        async def get_sticker_set(self, name):
            if not self.created:
                raise TelegramBadRequest(method=GetStickerSet(name=name), message="STICKERSET_INVALID")
            return await super().get_sticker_set(name)

        async def create_new_sticker_set(self, *, user_id, name, title, stickers):
            assert user_id == 123
            assert len(stickers) == 8
            assert stickers[0].format == "video"
            assert all(item.format == "static" for item in stickers[1:])
            self.pack.stickers[0].is_video = True
            self.pack.stickers[0].file_id = "happy-created"
            self.created = True

    bot = NewBot()
    asyncio.run(stickers.ensure(bot))
    assert bot.created
    assert bot.replacements == []
    assert stickers._ids["happy"] == "happy-created"


def test_a_new_emotion_joins_the_existing_pack(artwork):
    bot = PackBot()
    bot.pack.stickers = [s for s in bot.pack.stickers if s.emoji != stickers.EMOJI["eating"]]
    (artwork / "eating.webm").write_bytes(b"eats")

    async def add(*, user_id, name, sticker):
        assert (user_id, sticker.emoji_list, sticker.sticker.path.name) == (123, ["😋"], "eating.webm")
        bot.pack.stickers.append(SimpleNamespace(emoji="😋", file_id="eating-video", is_video=True))

    bot.add_sticker_to_set = add
    asyncio.run(stickers.ensure(bot))
    assert stickers._ids["eating"] == "eating-video"
    asyncio.run(stickers.ensure(bot))
    assert len(bot.pack.stickers) == len(stickers.EMOJI)


def test_every_emotion_has_a_video_telegram_accepts():
    for emotion in stickers.EMOJI:
        assert 0 < (stickers.DIR / f"{emotion}.webm").stat().st_size <= 256 * 1024
