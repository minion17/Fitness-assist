from datetime import timedelta
from types import SimpleNamespace as O
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.api.main import app, clock, get_session, telegram_user


def test_feedback_reads_only_owned_program_day_and_recent_records():
    now = clock.now()
    e = O(exercise_id=99, exercise=O(source_id="Pushups", equipment=[],is_bodyweight=True), reps="8-10", sets=2, unit="reps", superset=None)
    def log(days):
        return O(completed_at=now-timedelta(days=days), effort=None, sets=[
            O(exercise_id=99, set_number=i, reps=10, duration_seconds=None, weight_kg=0, effort="easy") for i in (1, 2)
        ])
    class ReadOnly:
        async def scalar(self, query):
            assert query.is_select
            params = query.compile().params
            if "telegram_id_1" in params:
                return 7
            assert params["owner_user_id_1"] == 7
            return None if params["id_1"] == 101 else O(items=[e])
        async def get(self, model, key):
            assert model.__name__=="Program" and key==21
            return O(training_schedule={"kind":"weekly"})
        async def scalars(self, query):
            assert query.is_select
            params = query.compile().params
            assert params["user_id_1"] == 7 and params["program_day_id_1"] == 100
            return O(all=lambda: [log(1), log(3)])

    with patch.dict(app.dependency_overrides, {telegram_user: lambda: {"id": 836}, get_session: lambda: ReadOnly()}):
        client = TestClient(app)
        result = client.get("/api/programs/21/days/100/feedback")
        assert result.status_code == 200, result.text
        assert result.json()[0]["code"] == "bodyweight"
        assert client.get("/api/programs/21/days/101/feedback").status_code == 404
