"""Share poster exposes only selected-month aggregate metrics."""
from io import BytesIO

from PIL import Image

from backend.bot.month_poster import poster_metrics, poster_period, render_month


def month(**changes):
    return dict(month="2026-11", title="ноябрь", start="2026-11-01", end="2026-11-30",
                complete=True, workouts=12, strike_days=9, active_days=18,
                logged_days=22, water_l=43.5, water_days=24, **changes)


def test_month_metrics_use_real_values_and_no_individual_details():
    w = month(first_name="Sensitive", food_items=["Private food"], weight=92,
              records=[{"exercise": "Private exercise", "kg": 120}])
    assert [(m[0], m[1]) for m in poster_metrics(w)] == [
        ("training", "12"), ("strike", "9"), ("food", "22"), ("water", "43,5")]


def test_sparse_metrics_dont_invent_zero_or_false_strike():
    w = month()
    w.update(workouts=0, strike_days=0, active_days=3, logged_days=0, water_l=None, water_days=0)
    assert [(m[0], m[1]) for m in poster_metrics(w)] == [("active", "3")]


def test_period_full_and_partial_uses_actual_end_date():
    w = month()
    assert poster_period(w) == "01.11.26 – 30.11.26"
    w.update(complete=False, end="2026-11-08")
    assert poster_period(w) == "01.11.26 – 08.11.26"


def test_real_export_is_1080x1920_and_privacy_allowlisted():
    w = month()
    png = render_month(w, "dark", "#a98bff")
    img = Image.open(BytesIO(png))
    assert img.format == "PNG" and img.size == (1080, 1920)
    assert img.mode == "RGB"
    # Private details cannot alter even one pixel.
    private = month(first_name="Sensitive", record={"exercise": "Private", "kg": 100}, food="Sensitive", weight=81)
    assert render_month(private, "dark", "#a98bff") == png


def test_partial_light_skin_export_is_distinct():
    w = month()
    dark = render_month(w, "dark", None)
    w.update(complete=False, end="2026-11-08", workouts=0, strike_days=0, active_days=3, logged_days=0, water_l=None, water_days=0)
    light = render_month(w, "light", "#ff8a5b", "black")
    img = Image.open(BytesIO(light))
    assert img.size == (1080, 1920) and light != dark
    assert img.getpixel((30, 1800))[0] > 200


def test_water_preserves_logged_millilitre_precision():
    w = month()
    w.update(water_l=0.005, water_days=1)
    assert poster_metrics(w)[-1][1] == "0,005"
    assert poster_metrics(w)[1][2] == "Ударных дней"


def test_poster_exposes_only_big_number_and_simple_label():
    assert poster_metrics(month()) == [
        ("training", "12", "Тренировок"), ("strike", "9", "Ударных дней"),
        ("food", "22", "Дней с питанием"), ("water", "43,5", "Литров воды")]


def test_poster_header_ignores_untrusted_month_title():
    from backend.bot.month_poster import poster_header
    w = month()
    w["title"] = "Private profile"
    assert poster_header(w) == ("НОЯБРЬ", "Итоги месяца", "01.11.26 – 30.11.26")
    w.update(complete=False, end="2026-11-08")
    assert poster_header(w) == ("НОЯБРЬ", "Итоги на сегодня", "01.11.26 – 08.11.26")
