"""XP economy: spending never lowers the level or a rating, nothing is bought twice or on credit, and farming is capped."""
import random
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from conftest import PROFILE, USER, make_init_data
from sqlalchemy import func, select, update


def person(client, xp=0, profile=False):
    from backend.database.db import SessionLocal
    from backend.database.models import User, XpEvent

    tg = random.randint(3 * 10**9, 4 * 10**9)
    h = {"Authorization": f"tma {make_init_data({**USER, 'id': tg})}"}
    uid = client.post("/api/auth", headers=h).json()["id"]
    if profile:
        assert client.put("/api/profile", headers=h, json=PROFILE).status_code == 200

    async def give():
        async with SessionLocal() as s:
            s.add(XpEvent(user_id=uid, event_type="quest_80", event_key="test:start", xp=xp))
            await s.execute(update(User).where(User.id == uid).values(xp=xp))
            await s.commit()
    if xp:
        client.portal.call(give)
    return h, uid


def test_spending_keeps_level_and_ratings(client):
    h, uid = person(client, 1500)
    before = client.post("/api/auth", headers=h).json()["progress"]
    assert before["available"] == 1500 and before["style"] is None
    buy = lambda code: client.post("/api/shop/buy", headers=h, json={"code": code})  # noqa: E731
    r = buy("flame")
    assert r.status_code == 200 and r.json()["available"] == 500 and r.json()["worn"] == "flame"
    assert buy("flame").status_code == 409 and buy("gold").status_code == 409 and buy("nothing").status_code == 404
    after = client.post("/api/auth", headers=h).json()["progress"]
    assert (after["xp"], after["level"]) == (before["xp"], before["level"]) and after["available"] == 500 and after["style"] == "flame"
    me = next(m for m in client.get("/api/league", headers=h).json()["members"] if m["me"])
    assert me["xp"] == 1500 and me["style"] == "flame"
    assert client.post("/api/shop/wear", headers=h, json={"code": "gold"}).status_code == 409
    assert client.post("/api/shop/wear", headers=h, json={"code": None}).json()["worn"] is None


def test_two_taps_at_once_buy_one_freeze(client):
    h, _ = person(client, 1000)
    with ThreadPoolExecutor(4) as pool:
        codes = sorted(r.status_code for r in pool.map(lambda _: client.post("/api/shop/buy", headers=h, json={"code": "freeze"}), range(4)))
    assert codes == [200, 409, 409, 409]
    s = client.get("/api/shop", headers=h).json()
    assert s["available"] == 700 and s["freeze"]["have"] == 1 and "через 7 дн" in s["freeze"]["blocked"]


def test_level_gives_a_style_for_free(client):
    h, _ = person(client, 2700)  # level 10
    s = client.get("/api/shop", headers=h).json()
    assert s["level"] == 10 and [i["owned"] for i in s["styles"]] == [True, False, False, False]
    assert {"title": "Все привычки за день", "xp": 20} in s["earn"]
    assert client.post("/api/shop/buy", headers=h, json={"code": "neon"}).status_code == 409
    assert client.post("/api/shop/wear", headers=h, json={"code": "neon"}).json()["available"] == 2700


def test_weekly_caps(client):
    from backend.database.db import SessionLocal
    from backend.database.models import XpEvent
    from backend.database.rewards import award_xp

    _, uid = person(client)

    async def run():
        got = {}
        async with SessionLocal() as s:
            for rule in ("personal_record", "body_measurement", "workout_completed", "challenge_done"):
                got[rule] = 0
                for day in range(7):
                    for n in range(3):
                        got[rule] += bool(await award_xp(s, uid, rule, f"{rule}:{day}:{n}"))
                    await s.execute(update(XpEvent).where(XpEvent.user_id == uid).values(created_at=XpEvent.created_at - timedelta(hours=23)))
                    await s.commit()
        return got
    assert client.portal.call(run) == {"personal_record": 5, "body_measurement": 3, "workout_completed": 6, "challenge_done": 2}


def test_finished_day_in_the_norm_pays_once(client, seeded):
    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import FoodLog, Product, XpEvent

    h, uid = person(client, profile=True)
    goal = client.post("/api/auth", headers=h).json()["profile"]["targets_base"]["calories"]

    async def eat(days_ago, meals):
        async with SessionLocal() as s:
            p = await s.scalar(select(Product).where(Product.owner_user_id.is_(None), Product.kcal > 100).limit(1))
            at = clock.local_start(clock.today() - timedelta(days=days_ago)) + timedelta(hours=12)
            s.add_all([FoodLog(user_id=uid, product_id=p.id, amount_g=goal / len(meals) / p.kcal * 100, meal_type=m, logged_at=at) for m in meals])
            await s.commit()

    async def paid():
        async with SessionLocal() as s:
            return await s.scalar(select(func.count()).where(XpEvent.user_id == uid, XpEvent.event_type == "daily_nutrition_goal"))
    client.portal.call(eat, 0, ["breakfast", "lunch"])  # today isn't over
    client.portal.call(eat, 1, ["breakfast", "lunch", "dinner"])
    client.portal.call(eat, 2, ["lunch"])  # one line for the whole day
    assert client.get("/api/quests", headers=h).json()["norm_xp"] == 30
    assert client.get("/api/quests", headers=h).json()["norm_xp"] == 0 and client.portal.call(paid) == 1


def test_challenge_against_an_idle_friend_pays_nothing(client):
    from backend.api.challenges import finish_challenges
    from backend.core import clock
    from backend.database.db import SessionLocal
    from backend.database.models import Challenge, ChallengeCheck, ChallengeMember, Outbox, User

    (_, a), (_, b) = person(client), person(client)

    async def run():
        async with SessionLocal() as s:
            start = clock.today() - timedelta(days=10)
            c = Challenge(creator_id=a, title="Зарядка", emoji="🔥", days=7, start_day=start)
            s.add(c)
            await s.flush()
            s.add_all([ChallengeMember(challenge_id=c.id, user_id=u, joined=True) for u in (a, b)])
            s.add_all([ChallengeCheck(challenge_id=c.id, user_id=a, day=start + timedelta(days=d)) for d in range(7)])
            await s.commit()
            await finish_challenges(s)
            return await s.scalar(select(User.xp).where(User.id == a)), await s.scalar(select(Outbox.text).where(Outbox.user_id == a))
    xp, text = client.portal.call(run)
    assert xp == 0 and "цель выполнена" in text and "прошёл и друг" in text
