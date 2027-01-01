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
        sleep=None
        recent=[]
        async def scalar(self, query):
            assert query.is_select
            params = query.compile().params
            if "telegram_id_1" in params:
                return O(id=7,device_tz="UTC")
            assert params["owner_user_id_1"] == 7
            return None if params["id_1"] == 101 else O(items=[e])
        async def get(self, model, key):
            if model.__name__=="DailyCheckin":
                assert key==(7,clock.now().date())
                return O(sleep=self.sleep) if self.sleep is not None else None
            assert model.__name__=="Program" and key==21
            return O(training_schedule={"kind":"weekly"})
        async def scalars(self, query):
            assert query.is_select
            params = query.compile().params
            assert params["user_id_1"] == 7 and params["program_day_id_1"] == 100
            return O(all=lambda: [log(1), log(3)])
        async def execute(self, query):
            assert query.is_select
            params=query.compile().params
            assert params["user_id_1"]==7 and params["program_day_id_1"]==100
            assert "IS DISTINCT FROM" in str(query) and "completed_at <=" in str(query)
            return O(all=lambda:self.recent)

    with patch.dict(app.dependency_overrides, {telegram_user: lambda: {"id": 836}, get_session: lambda: ReadOnly()}):
        client = TestClient(app)
        result = client.get("/api/programs/21/days/100/feedback")
        assert result.status_code == 200, result.text
        assert result.json()[0]["code"] == "bodyweight"
        ReadOnly.sleep=1
        held=client.get("/api/programs/21/days/100/feedback").json()[0]
        assert held["code"]=="sleep_hold" and held["next_target"]=={"weight_kg":0,"reps":[10,10]}
        ReadOnly.sleep=None
        ReadOnly.recent=[(now-timedelta(hours=20),123,True,None,99,1,None,"hard")]
        held=client.get("/api/programs/21/days/100/feedback").json()[0]
        assert held["code"]=="recent_hard_hold" and held["next_target"]=={"weight_kg":0,"reps":[10,10]}
        assert held["workload"]=={"recent_sets":1,"previous_sets":0,"recent_sessions":1,"previous_sessions":0,"planned_sets":2}
        # A hard same-assignment exposure earlier today must not disappear
        # if a later easy record wins same-date deduplication.
        ReadOnly.recent=[(now-timedelta(hours=20),123,False,None,99,1,None,"hard")]
        same=client.get("/api/programs/21/days/100/feedback").json()[0]
        assert same["code"]=="recent_hard_hold" and same["next_target"]=={"weight_kg":0,"reps":[10,10]}
        ReadOnly.recent=[]
        assert client.get("/api/programs/21/days/101/feedback").status_code == 404


def test_feedback_api_returns_corresponding_mixed_working_slot_targets():
    now=clock.now()
    item=O(id=12,exercise_id=99,exercise=O(source_id='Barbell_Bench_Press',equipment=['Штанга'],is_bodyweight=False),reps='8-10',sets=2,unit='reps',superset=None,load_step_kg=2.5)
    def log(days,weights):
        return O(completed_at=now-timedelta(days=days),effort=None,sets=[O(exercise_id=99,planned_item_id=12,set_number=i,reps=10,duration_seconds=None,weight_kg=w,effort='easy') for i,w in enumerate(weights,1)])
    class ReadOnly:
        async def scalar(self,query):
            return O(id=7,device_tz='UTC') if 'telegram_id_1' in query.compile().params else O(items=[item])
        async def get(self,model,key):
            return O(training_schedule={'kind':'weekly'}) if model.__name__=='Program' else None
        async def scalars(self,query):
            return O(all=lambda:[log(1,[80,70]),log(3,[80,65])])
        async def execute(self,query):
            return O(all=lambda:[])
    with patch.dict(app.dependency_overrides,{telegram_user:lambda:{'id':836},get_session:lambda:ReadOnly()}):
        response=TestClient(app).get('/api/programs/21/days/100/feedback')
        assert response.status_code==200,response.text
        assert response.json()[0]['next_target']=={'weights_kg':[82.5,70],'reps':[8,10]}
