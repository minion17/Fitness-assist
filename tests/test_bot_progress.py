"""The bot's /progress, /streak and the muscles of /workout say what the app's screens say."""
import random
from types import SimpleNamespace

from tests.conftest import make_init_data
from tests.test_backend import PROFILE, USER, FakeCall, FakeMsg, buttons_of


def account(client):
    tg_id = random.randint(3 * 10**9, 4 * 10**9)
    return tg_id, {"Authorization": f"tma {make_init_data({**USER, 'id': tg_id})}"}


def test_progress_and_streak_match_the_app(client, seeded):
    from backend.bot import progress

    tg_id, h = account(client)
    log: list = []
    client.portal.call(progress.progress_cmd, FakeMsg(tg_id, log=log))
    assert "анкета" in log[-1][0]
    client.put("/api/profile", headers=h, json=PROFILE)
    client.portal.call(progress.progress_cmd, FakeMsg(tg_id, log=log))
    assert "Пока нет записей" in log[-1][0]
    client.portal.call(progress.streak_cmd, FakeMsg(tg_id, log=log))
    assert "0 дней подряд" in log[-1][0] and "запускает серию" in log[-1][0]

    p = client.post("/api/products", headers=h, json={"name": "Обед дня", "kcal": 100, "protein_g": 10, "fat_g": 2, "carbs_g": 8}).json()
    goal = client.get("/api/stats?days=7", headers=h).json()["days"][-1]["goal"]
    r = client.post("/api/food-logs", headers=h, json={"product_id": p["id"], "amount_g": goal, "meal_type": "lunch"})  # exactly the day's norm
    assert r.status_code == 200, r.text
    client.post("/api/checkin", headers=h, json={"sleep": 3, "energy": 2})
    client.portal.call(progress.progress_cmd, FakeMsg(tg_id, log=log))
    text, markup = log[-1]
    assert "Эта неделя" in text and "В норме: 1 из 1 дней" in text and "1 из 1 ночей" in text
    assert any(b.web_app and "open=progress" in b.web_app.url for b in buttons_of(markup))
    client.portal.call(progress.progress_period, FakeCall(tg_id, "pg:month", log))
    assert "Этот месяц" in log[-1][0] and "В норме: 1 из 1 дней" in log[-1][0]

    client.portal.call(progress.streak_cmd, FakeMsg(tg_id, log=log))
    app = client.get("/api/streak", headers=h).json()
    assert f"{app['streak']} день подряд" in log[-1][0] and "уже засчитан" in log[-1][0] and f"Активных дней: {app['active_30']} из 30" in log[-1][0]


def test_words_reach_the_right_handler():
    from backend.bot.progress import ASKS_PROGRESS, ASKS_STREAK

    assert ASKS_PROGRESS.match("Мой прогресс") and ASKS_PROGRESS.match("прогресс?") and not ASKS_PROGRESS.match("прогресс бар 40 г")
    assert ASKS_STREAK.match("серия") and ASKS_STREAK.match("Моя серия дней") and not ASKS_STREAK.match("серия батончиков 2 шт")


def test_muscle_shares_follow_the_app_rule():
    from backend.bot.progress import muscle_shares

    def ex(primary, secondary, sets):
        return SimpleNamespace(sets=sets, exercise=SimpleNamespace(primary_muscles=primary, secondary_muscles=secondary))

    assert muscle_shares(SimpleNamespace(items=[ex(["chest"], ["shoulders", "triceps"], 4)])) == [("chest", 50)]
    assert muscle_shares(SimpleNamespace(items=[ex(["chest"], ["triceps"], 3), ex(["triceps"], [], 2)])) == [("triceps", 54), ("chest", 46)]
    assert muscle_shares(SimpleNamespace(items=[ex(None, None, 3)])) == []


def test_workout_message_names_muscles_and_what_is_tired(client, seeded):
    from backend.bot import chat

    tg_id, h = account(client)
    client.put("/api/profile", headers=h, json=PROFILE)
    program = next(p for p in client.get("/api/programs", headers=h).json() if p["days"] and p["days"][0]["exercises"])
    exercise_id = program["days"][0]["exercises"][0]["exercise_id"]

    async def prepare(train: bool):
        from backend.core import clock
        from backend.database.db import SessionLocal
        from backend.database.models import Exercise, User, WorkoutLog, WorkoutSet
        from sqlalchemy import select

        async with SessionLocal() as s:
            (await s.get(Exercise, exercise_id)).primary_muscles = ["quadriceps"]
            user = await s.scalar(select(User).where(User.telegram_id == tg_id))
            user.program_id = program["id"]
            if train:
                log = WorkoutLog(user_id=user.id, title="Своя", started_at=clock.now())
                s.add(log)
                await s.flush()
                s.add(WorkoutSet(workout_log_id=log.id, exercise_id=exercise_id, set_number=1, reps=8, weight_kg=50))
            await s.commit()

    log: list = []
    client.portal.call(prepare, False)
    client.portal.call(chat.workout_cmd, FakeMsg(tg_id, log=log))
    text, markup = log[-1]
    assert "🎯" in text and "квадрицепс" in text and "Ещё не восстановились" not in text
    assert any(b.web_app and "open=readiness" in b.web_app.url for b in buttons_of(markup))
    client.portal.call(prepare, True)
    client.portal.call(chat.workout_cmd, FakeMsg(tg_id, log=log))
    assert "квадрицепс" in log[-1][0].split("Ещё не восстановились")[1]
