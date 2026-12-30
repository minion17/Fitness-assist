"""Real frontend-generated synthetic fixtures, verified on the server."""
import copy
import json
from pathlib import Path

from conftest import grant_pro, new_user_headers


def test_personalized_snapshots_save_and_log_without_relaxing_selected_meals(client, seeded):
    cases = json.loads((Path(__file__).parent / "fixtures/meal_personal_v2.json").read_text())
    assert len(cases) == 3
    other = new_user_headers()
    for case in cases:
        h = new_user_headers()
        grant_pro(client, h)
        assert client.post("/api/consent", headers=h, json={"health": True}).status_code == 200
        result = client.put("/api/meal-plan", headers=h, json=case)
        assert result.status_code == 200, result.text
        assert client.get("/api/meal-plan", headers=h).json()["plan"] == case["plan"]
        assert client.get("/api/meal-plan", headers=other).json() is None
        first = case["plan"]["days"][0]["meals"][0]
        assert client.put("/api/meal-plan/today/0", headers=h, json={"completed": True}).status_code == 200
        diary = client.get("/api/food-logs", headers=h).json()["items"]
        assert len(diary) == 1 and abs(diary[0]["kcal"] - first["nutrition"]["kcal"]) < .01
        for field in ("snackPolicy", "foodQuality"):
            broken = copy.deepcopy(case)
            broken["input"][field] = "invalid"
            assert client.put("/api/meal-plan", headers=h, json=broken).status_code == 422
        if "snack" in case["input"]["selectedMeals"]:
            broken = copy.deepcopy(case)
            broken["input"]["selectedMeals"].remove("snack")
            # An older automatic plan may add a snack; an explicit plan cannot.
            assert client.put("/api/meal-plan", headers=h, json=broken).status_code == 422
        assert client.get("/api/meal-plan", headers=h).json()["plan"] == case["plan"]
