from datetime import date
from backend.core.training_schedule import upcoming_dates, schedule_slots


def test_2_2_uses_free_day_not_fixed_weekday():
    config={"kind":"2_2","anchor":"2026-12-21"}
    assert schedule_slots(config)==2
    assert upcoming_dates(config,date(2026,12,22),4)==[
        date(2026,12,25),date(2026,12,29),date(2027,1,2),date(2027,1,6)]
    # recorded late on second free day: the next first free day is not skipped
    assert upcoming_dates(config,date(2026,12,22),2,last_completed=date(2026,12,22))[0]==date(2026,12,25)


def test_7_7_skips_work_week_and_preserves_recovery():
    config={"kind":"7_7","anchor":"2026-12-21","sessions":3}
    assert schedule_slots(config)==3
    assert upcoming_dates(config,date(2026,12,21),5)==[
        date(2026,12,21),date(2026,12,24),date(2026,12,27),date(2027,1,4),date(2027,1,7)]
    assert upcoming_dates(config,date(2026,12,28),1,last_completed=date(2026,12,27))==[date(2027,1,4)]
    assert upcoming_dates(config,date(2026,12,20),1)==[date(2026,12,21)]


def test_weekly_and_flexible():
    assert upcoming_dates({"kind":"weekly","weekdays":[0,2,4]},date(2026,12,22),3)==[
        date(2026,12,23),date(2026,12,25),date(2026,12,28)]
    assert upcoming_dates({"kind":"flexible","sessions":2},date(2026,12,22),2,last_completed=date(2026,12,22))==[
        date(2026,12,25),date(2026,12,29)]
