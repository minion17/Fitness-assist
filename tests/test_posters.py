"""Posters for results, badges and announcements: drawn with awkward names, queued once, sent under the text or as text."""
import asyncio
import random

from conftest import USER, make_init_data

ODD = "Константин 🔥 Константинопольский-Задунайский"


def test_queued_cards_draw_with_awkward_input():
    from backend.bot import posters as p

    tiles = [["check", "1 000 000 кг", ODD]] * 3
    for card in (
        {"kind": "result", "scene": "award", "icon": "flame", "title": "Дуэль:", "word": "победа!", "big": "123456 : 99999", "unit": "тренировок", "note": ODD * 3, "items": tiles},
        {"kind": "result", "scene": "stats", "icon": "bars", "title": "Друг", "word": "итоги", "big": "0", "unit": "из 0", "note": "", "items": [], "share": 7.5},
        {"kind": "badge", "code": "iron_will_1", "title": "Месяц без пропусков", "hint": "Дни выполнения цели по питанию: 365", "xp": 25, "have": 3, "more": 2},
        {"kind": "badge", "code": "no_such_badge", "title": "Новая", "hint": "", "xp": 25, "have": 1},
        {"kind": "update", "text": "🏆 Новое в Nextly\n\n" + "\n".join(["• " + "очень длинный пункт списка " * 6] * 9)},
        {"kind": "update", "text": "🔥"},
    ):
        jpg = p.queued(card)
        assert jpg[:3] == b"\xff\xd8\xff" and len(jpg) < 400_000


def test_new_badges_come_as_one_poster(client):
    from sqlalchemy import select

    from backend.api.stats import badge_posters
    from backend.bot import posters
    from backend.database.db import SessionLocal
    from backend.database.models import Outbox, User
    from backend.database.rewards import award_xp

    tg = random.randint(3 * 10**9, 4 * 10**9)
    h = {"Authorization": f"tma {make_init_data({**USER, 'id': tg})}"}
    client.post("/api/auth", headers=h)
    assert client.post("/api/water", headers=h, json={"delta_ml": 250}).status_code == 200

    async def run():
        async with SessionLocal() as s:
            user = await s.scalar(select(User).where(User.telegram_id == tg))
            await award_xp(s, user.id, "water_goal", "test:poster")  # the loop looks at people who have just earned XP
            await badge_posters(s)
            await badge_posters(s)
            return [(m.text, m.card) for m in await s.scalars(select(Outbox).where(Outbox.card.is_not(None)))], \
                [m.card for m in await s.scalars(select(Outbox).where(Outbox.telegram_id == tg)) if m.card]

    everything, mine = client.portal.call(run)
    assert len(mine) == 1 and mine[0]["code"] == "first_water" and mine[0]["have"] == 1
    for text, card in everything:  # what the duel, league, challenge and team tests queued must draw too
        if card:
            assert posters.queued(card)[:3] == b"\xff\xd8\xff", text


def test_poster_falls_back_to_text():
    from backend.bot.outbox import send_poster

    sent = []

    class Bot:
        async def send_message(self, chat_id, text, **kw):
            sent.append(("text", text))

        async def send_photo(self, chat_id, photo, caption=None, **kw):
            sent.append(("photo", caption))

    asyncio.run(send_poster(Bot(), 1, "привет", {"kind": "unknown"}))
    asyncio.run(send_poster(Bot(), 1, "Новое", {"kind": "update", "text": "Новое"}))
    long = "я" * 1100
    asyncio.run(send_poster(Bot(), 1, long, {"kind": "update", "text": long}))
    assert sent == [("text", "привет"), ("photo", "Новое"), ("photo", None), ("text", long)]
