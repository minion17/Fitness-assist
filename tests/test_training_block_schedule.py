from datetime import date
from backend.core.training_block_schedule import next_block_schedule

def test_new_block_respects_previous_workout_and_weekday():
    config={"kind":"weekly","weekdays":[0,2,4]}
    result=next_block_schedule(config, None, 3, date(2026,12,21), date(2026,12,21))
    assert result == {"kind":"weekly","weekdays":[0,2,4],"not_before":"2026-12-22"}
    assert config == {"kind":"weekly","weekdays":[0,2,4]}

def test_shift_uses_a_recovery_day_without_changing_anchor():
    config={"kind":"7_7","anchor":"2026-12-21","sessions":3}
    result=next_block_schedule(config, None, 3, date(2026,12,27), date(2026,12,27))
    assert result["not_before"] == "2026-12-29"
    assert result["anchor"] == config["anchor"]

def test_legacy_program_preserves_profile_days_if_matching():
    assert next_block_schedule(None,[0,2,4],3,date(2026,12,22),date(2026,12,21)) == {
        "kind":"weekly","weekdays":[0,2,4],"not_before":"2026-12-22"}

def test_legacy_profile_mismatch_is_flexible_not_fake_weekdays():
    result=next_block_schedule(None,[0,2,4],2,date(2026,12,22),date(2026,12,21))
    assert result=={"kind":"flexible","sessions":2,"anchor":"2026-12-21","not_before":"2026-12-23"}

def test_old_history_does_not_delay_schedule():
    result=next_block_schedule({"kind":"2_2","anchor":"2026-12-21"},None,2,date(2026,12,22),date(2026,12,1))
    assert result["not_before"]=="2026-12-22"

def test_future_existing_start_boundary_retained():
    result=next_block_schedule({"kind":"flexible","sessions":2,"not_before":"2027-01-01"},None,2,date(2026,12,22),date(2026,12,21))
    assert result["not_before"]=="2027-01-01"

def test_calendar_honors_boundary_on_a_preferred_day():
    from backend.core.training_schedule import upcoming_dates
    config={"kind":"weekly","weekdays":[0,2,4],"not_before":"2026-12-22"}
    assert upcoming_dates(config,date(2026,12,21),2)==[date(2026,12,23),date(2026,12,25)]
