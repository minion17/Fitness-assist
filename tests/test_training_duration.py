from datetime import datetime, timedelta, timezone
from types import SimpleNamespace as Obj

from backend.core.training_duration import duration_history

NOW = datetime(2026, 12, 25, 12, tzinfo=timezone.utc)
ITEM = dict(planned_item_id=10, exercise_id=5, sets=3, reps='8-10', unit='reps', rest_seconds=90, superset=None)


def log(minutes, at=NOW, **kwargs):
    rows=[Obj(planned_item_id=10, exercise_id=5, set_number=n, reps=8, duration_seconds=None) for n in range(1,4)]
    return Obj(**{**dict(program_day_id=1, plan_snapshot=[dict(ITEM)], after=False, started_at=at-timedelta(minutes=minutes),
                        completed_at=at, sets=rows), **kwargs})


def test_duration_uses_median_and_range_only_after_three_comparable_complete_sessions():
    data=[log(40, NOW-timedelta(days=1)),log(60,NOW-timedelta(days=2)),log(48,NOW)]
    assert duration_history([ITEM],data[:2],NOW)=={'sample_count':2,'last_minutes':40}
    assert duration_history([ITEM],data,NOW)=={
        'sample_count':3,'last_minutes':48,'median_minutes':48,'min_minutes':40,'max_minutes':60}


def test_excludes_manual_incomplete_substitution_extras_and_missing_snapshots():
    actual=log(44).sets
    substitute=[Obj(**{**vars(actual[0]),'exercise_id':99}),*actual[1:]]
    data=[log(25,after=True),log(30,sets=actual[:2]),log(45,sets=substitute),
          log(55,sets=actual+[actual[0]]),log(50,plan_snapshot=None),log(20,completed_at=None),
          log(90,plan_snapshot=[{**ITEM,'sets':4}]),log(30,plan_snapshot=[{**ITEM,'rest_seconds':60}]),
          log(38,plan_snapshot=[{**ITEM,'reps':'6-8'}]),
          log(50,plan_snapshot=[{k:v for k,v in ITEM.items() if k!='rest_seconds'}]),log(42)]
    assert duration_history([ITEM],data,NOW)=={'sample_count':1,'last_minutes':42}
    assert duration_history([ITEM],data[:-1],NOW) is None


def test_rejects_clock_anomalies_and_old_sessions_and_limits_recent_sample():
    data=[log(1, NOW+timedelta(days=1)),log(-1),log(361),log(40,NOW-timedelta(days=91))]
    data.extend(log(n,NOW-timedelta(days=n-10)) for n in range(10,20))
    assert duration_history([ITEM],data,NOW)=={
        'sample_count':6,'last_minutes':10,'median_minutes':13,'min_minutes':10,'max_minutes':15}
