from types import SimpleNamespace
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from fastapi.testclient import TestClient
from backend.api.main import app, get_session, telegram_user
from test_training_intent import catalog, profile


def test_preview_is_read_only_and_refuses_unconfirmed_inventory():
    class ReadOnly:
        async def scalar(self, query):
            assert query.is_select
            assert query.compile().params == {"telegram_id_1": 836}
            return SimpleNamespace(id=7,telegram_id=836,pro_until=datetime.now(timezone.utc)+timedelta(days=1))

        async def get(self, model, key):
            assert key == 7
            return profile()

        async def scalars(self, query):
            assert query.is_select
            assert "exercises.owner_user_id IS NULL" in str(query)
            return SimpleNamespace(all=catalog)

    with patch.dict(app.dependency_overrides, {telegram_user:lambda:{"id":836},get_session:lambda:ReadOnly()}):
        client = TestClient(app)
        path = "/api/programs/generate/preview"
        body = {"goal":"maintain","priority":"bench","equipment":["Штанга","Скамья","Стойки"]}
        good = client.post(path,json=body)
        assert good.status_code==200, good.text
        assert good.json()["goal"]=="maintain"
        assert sum(any(i["source_id"]=="Barbell_Bench_Press_-_Medium_Grip" for i in d["exercises"]) for d in good.json()["days"])==2
        body["equipment"].remove("Стойки")
        bad = client.post(path,json=body)
        assert bad.status_code==422 and "Стойки" in bad.json()["detail"]
