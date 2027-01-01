"""«Для тебя» in the ready answers: every question answers from the person's own data, whoever they are."""
import random
from datetime import date, timedelta

from tests.conftest import make_init_data
from tests.test_backend import PROFILE, USER, FakeMsg

HABITS = range(501, 510)  # smoking, alcohol, losing control over food: general answers on purpose, no one's numbers
CARDIO_REFERENCE = {102, 551, 552, 553, 554, 556, 557, 558, 559}  # general evidence, no guessed personal recovery or energy data


def account():
    tg_id = random.randint(3 * 10**9, 4 * 10**9)
    return tg_id, {"Authorization": f"tma {make_init_data({**USER, 'id': tg_id})}"}


def mine(client, h):
    d = client.get("/api/faq", headers=h).json()
    return d["has_profile"], {i["id"]: i["mine"] for i in d["items"]}


def test_answers_follow_the_profile_and_the_diary(client, seeded):
    from backend.api import faq_personal
    from backend.bot import chat

    tg_id, h = account()
    has, lines = mine(client, h)
    assert not has and set(lines.values()) == {None}  # nothing is known yet: the plain answers

    full = {**PROFILE, "sessions_per_week": 3, "session_minutes": 60, "training_days": [0, 2, 4], "experience": "beginner", "sleep_hours": 6.5, "meals_per_day": 4}
    assert client.put("/api/profile", headers=h, json=full).status_code == 200
    has, lines = mine(client, h)
    norm = client.get("/api/profile", headers=h).json()["targets_base"]
    silent = {k for k, v in lines.items() if not v}
    assert has and silent == {*faq_personal.WOMEN, 266, 267, 281, *HABITS, *CARDIO_REFERENCE}  # a new person already gets a line nearly everywhere; 266 needs a workout, 267 is for a doctor, 281 is about privacy
    assert f"{norm['protein']} г" in lines[213] and "6,5 ч" in lines[230] and "3 тренировки" in lines[221]
    assert "3 тренировки" in lines[510]
    assert "Подтверждено тобой 0 из 18" in lines[244] and "взвешиваний пока нет" in lines[248]

    # the diary: 60 g of protein today, two weigh-ins, a waist
    p = client.post("/api/products", headers=h, json={"name": "Белок дня", "kcal": 200, "protein_g": 30, "fat_g": 2, "carbs_g": 8}).json()
    client.post("/api/food-logs", headers=h, json={"product_id": p["id"], "amount_g": 200, "meal_type": "lunch"})
    today = date.today()
    client.put("/api/measurements", headers=h, json={"measured_on": str(today - timedelta(days=1)), "weight_kg": 80, "waist_cm": 90})
    client.put("/api/measurements", headers=h, json={"measured_on": str(today), "weight_kg": 81.5, "waist_cm": 88})
    _, lines = mine(client, h)
    assert "записано 60 из" in lines[211] and "80 кг" in lines[201] and "81,5 кг" in lines[201] and "11 550 ккал" in lines[201]
    assert "90 см" in lines[202] and "88 см" in lines[202] and "Она уменьшается" in lines[202]
    # Logged food alone does not count as explicitly confirmed review evidence.
    assert "Подтверждено тобой 0 из 18" in lines[244]
    prior = str(today - timedelta(days=1))
    assert client.post("/api/food-logs", headers=h, json={"product_id": p["id"], "amount_g": 200, "meal_type": "lunch", "day": prior}).status_code == 200
    assert client.put("/api/food-day/review", headers=h, json={"day": prior, "complete": True}).json()["complete"]
    assert "Подтверждено тобой 1 из 18" in mine(client, h)[1][244]


    log: list = []
    client.portal.call(chat.any_text, FakeMsg(tg_id, "Сколько белка нужно, чтобы расти?", log))  # a textbook question in the chat is personal too
    assert "Для тебя: Твоя норма" in log[-1][0]


def test_lines_fit_very_different_people(client, seeded):
    bad = ("None", "nan", "{", "  ", "−−", "+−", "-1")
    for change in ({"goal": "mass_gain"}, {"goal": "maintenance", "sex": "female"}, {"goal": "weight_loss", "weight_kg": 140, "injury": "back", "allergies": ["dairy", "fish"]},
                   {"sex": "female", "weight_kg": 44, "height_cm": 150, "activity": "low", "goal": "weight_loss", "birth_year": 1950}):
        _, h = account()
        client.post("/api/consent", headers=h, json={"health": True})  # injuries and allergies are kept only with it
        assert client.put("/api/profile", headers=h, json={**PROFILE, **change}).status_code == 200
        _, lines = mine(client, h)
        assert all(lines[k] is None for k in CARDIO_REFERENCE)
        for k, v in lines.items():
            assert v is None or (30 < len(v) < 330 and not any(b in v for b in bad)), (change, k, v)
        assert ("творога" in lines[211]) == ("allergies" not in change)
        assert bool(lines[289]) == (change.get("sex") == "female")
        assert ("отмечена спина" in lines[229]) == ("injury" in change)


def test_no_calories_or_weight_for_a_teenager(client, seeded):
    _, h = account()
    client.put("/api/profile", headers=h, json={**PROFILE, "birth_year": date.today().year - 16, "sessions_per_week": 3, "session_minutes": 45})
    _, lines = mine(client, h)
    said = [v for v in lines.values() if v]
    assert said and not any("ккал" in v or " кг" in v or "пив" in v for v in said), said


def test_a_broken_line_never_breaks_the_answer(monkeypatch):
    from types import SimpleNamespace

    from backend.api import faq_personal
    from backend.bot import faq

    assert set(faq_personal.LINES) >= {i["id"] for i in faq.shown()} - {267, 281, *HABITS, *CARDIO_REFERENCE} and set(faq_personal.LINES) <= {i["id"] for i in faq.data()["items"]}
    monkeypatch.setitem(faq_personal.LINES, 201, lambda u: 1 / 0)
    assert faq_personal.line(201, SimpleNamespace(minor=False)) is None
