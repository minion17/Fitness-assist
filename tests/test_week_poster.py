from datetime import date, timedelta
from io import BytesIO
from pathlib import Path
import shutil
import subprocess
import json

import pytest
from PIL import Image

from backend.core.week_recap import summarize
from backend.bot.week_poster import render_week, week_still


def rows(values):
    start = date(2026, 12, 21)
    return [{"date": (start + timedelta(days=i)).isoformat(), "kcal": kcal, "goal": goal,
             "water_ml": water, "workouts": workouts} for i,(kcal,goal,water,workouts) in enumerate(values)]


def sample():
    return summarize(rows([(0,2145,0,0),(600,2145,2000,1),(0,2145,0,0),(743,2145,2200,1),
                           (0,2145,0,0),(0,2145,0,0),(0,2145,0,0)]), 5, [])


def test_partial_week_is_not_a_fake_best_day():
    s = sample()
    assert s["norm_days"] == 0 and s["food_days"] == 2 and s["best"] is None
    assert s["workouts"] == 2 and s["streak"] == 5 and s["active_days"] == 2 and s["avg_kcal"] == 672
    assert s["water_l"] == 2.1 and s["water_days"] == 2
    assert s["weight_delta"] is None


def test_missing_data_not_zero_and_daily_goals_are_used():
    s = summarize(rows([(0,2145,0,0)]*7), 0, [])
    assert s["norm_days"] is None and s["water_l"] is None and s["weight_delta"] is None and s["best"] is None
    s = summarize(rows([(2500,2500,0,0),(1800,2000,0,0),(2201,2000,0,0)] + [(0,2145,0,0)]*4),
                  4, [80.5,80.3])
    assert s["norm_days"] == 2 and s["best"]["date"] == "2026-12-21"
    assert s["weight_delta"] == -.2


@pytest.mark.parametrize("theme", ["dark", "green", "light"])
def test_story_png_real_portrait(theme):
    data, fmt = render_week(sample(), theme, "#a98bff", "lime", motion=False)
    assert fmt=="png"
    image=Image.open(BytesIO(data))
    assert image.size==(1080,1920) and image.format=="PNG"
    assert len(data)>30_000


def test_chat_poster_for_any_number_of_days():
    empty = (0, 2145, 0, 0)
    for values, streak, weights in (([empty], 0, []), ([(9000, 1200, 12500, 14)] * 3, 1234, [120, 88.4]), ([empty] * 7, 0, [])):
        jpg = week_still(summarize(rows(values), streak, weights), "dark", "#ff8a5b")
        assert Image.open(BytesIO(jpg)).size == (1080, 1920) and len(jpg) < 400_000


@pytest.mark.skipif(not shutil.which("ffmpeg") or not shutil.which("ffprobe"), reason="ffmpeg unavailable")
def test_story_mp4_is_playable_real_animation(tmp_path):
    data, fmt=render_week(sample(), "green", "#c3e04a", "lime", motion=True)
    assert fmt=="mp4"
    p=tmp_path/"story.mp4"
    p.write_bytes(data)
    probe=subprocess.run(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=codec_name,width,height,nb_frames","-of","json",str(p)],capture_output=True,check=True)
    stream=json.loads(probe.stdout)["streams"][0]
    assert stream["codec_name"]=="h264" and (stream["width"],stream["height"])==(720,1280)
    assert int(stream["nb_frames"])>=30
    md5=subprocess.run(["ffmpeg","-v","error","-i",str(p),"-f","framemd5","-"],capture_output=True,check=True).stdout
    hashes={line.split(b",")[-1].strip() for line in md5.splitlines() if not line.startswith(b"#")}
    assert len(hashes)>10


def test_story_motion_fails_to_png_when_encoder_missing(monkeypatch):
    monkeypatch.setattr(shutil,"which",lambda _:None)
    data,fmt=render_week(sample(),"green",None,"lime",motion=True)
    assert fmt=="png" and Image.open(BytesIO(data)).size==(1080,1920)


@pytest.mark.parametrize("skin", ["original", "lime", "black"])
def test_week_backdrop_uses_same_skin_asset_as_preview(skin):
    from backend.bot import week_poster
    path = week_poster.gym_backdrop(skin)
    assert path.name == f"{skin}.webp"
    assert path.parent.name == "week-posters"
    with Image.open(path) as image:
        assert image.size == (720, 1280)
        image.verify()


def test_gym_background_survives_export_and_theme_changes():
    from backend.bot.week_poster import _art
    from PIL import ImageChops
    # Compare outside the mascot, text and metric boxes so the background itself,
    # not different mascot art or statistics, must change with the chosen skin.
    a = _art(sample(), "dark", "#a98bff", "original").img.crop((1400, 100, 2050, 440))
    b = _art(sample(), "dark", "#a98bff", "black").img.crop((1400, 100, 2050, 440))
    light = _art(sample(), "light", "#a98bff", "black").img.crop((1400, 100, 2050, 440))
    assert ImageChops.difference(a,b).getbbox() is not None
    assert ImageChops.difference(b,light).getbbox() is not None


def test_activity_series_preserves_real_workout_water_and_food_per_day():
    s = sample()
    assert len(s["activity"]) == 7
    assert s["activity"][1] == {"date": "2026-12-22", "workouts": 1, "water_ml": 2000, "food": "logged", "food_pct": 28}
    assert s["activity"][0] == {"date": "2026-12-21", "workouts": 0, "water_ml": 0, "food": "empty", "food_pct": None}


def test_food_graph_reports_actual_percent_without_inventing_a_target():
    s = summarize(rows([(600,2145,0,0),(743,2145,0,0),(1000,0,0,0),(0,2145,0,0)]+[(0,2145,0,0)]*3),0,[])
    assert [r["food_pct"] for r in s["activity"]] == [28,35,None,None,None,None,None]


def test_export_entrance_has_staggered_counters_and_no_graph():
    from backend.bot.week_poster import entrance_opacity, metric_count, metric_stage
    assert entrance_opacity(0.0) == (0,0)
    assert entrance_opacity(.65)[0] == 1
    assert entrance_opacity(1.0) == (1,1)
    assert metric_stage(.95,0) == 0
    assert metric_stage(1.1,0) > metric_stage(1.1,3)
    assert metric_count(12,0,0,0) == "0"
    assert 0 < int(metric_count(12,1.4,0,0)) < 12
    assert metric_count(12,3,0,0) == "12"
    assert metric_count(12,1.05,3,0) == "0"
    assert metric_count(None,3,3,1,True) == "—"
    assert metric_count(-.2,0,3,1,True) == "0"
    assert metric_count(-.2,3,3,1,True) == "-0,2"
    assert metric_count(.2,3,3,1,True) == "+0,2"

def test_metrics_use_only_neutral_ink_and_the_selected_accent():
    from backend.bot.week_poster import metric_color
    from backend.bot.cards import palette
    for theme in ("dark","light","green"):
        for accent in ("#ff8a5b","#a98bff","#c8f169"):
            p=palette(theme,accent)
            assert [metric_color(i,p) for i in range(4)]==[p["text"],p["accent_text"],p["text"],p["text"]]

def test_strike_days_are_real_activity_within_period_not_streak_or_freezes():
    data=rows([(0,2145,0,0),(600,2145,0,0),(0,2145,2000,0),(0,2145,0,1),(0,2145,0,0),(0,2145,0,0),(0,2145,0,0)])
    data[0]["frozen"]=True
    data[4]["habits"]=1
    data[5]["strike"]=True  # authoritative unrounded activity
    s=summarize(data,55,[])
    assert s["strike_days"]==5 and s["streak"]==55

def test_flame_keeps_moving_after_the_counters_finish():
    from PIL import ImageChops
    from backend.bot.week_poster import _art, entrance_frame, _metric_xy
    s=sample()
    c=_art(s,"dark","#ff8a5b",capture_base=True)
    base=c.entrance_base.resize((720,1280))
    final=c.img.resize((720,1280))
    frames=[entrance_frame(base,final,c,s,"dark",t,{}) for t in (3.0,3.4)]
    x,y=_metric_xy(1)
    box=tuple(round(v*2/3) for v in (x-7,y+32,x+72,y+118))
    diff=ImageChops.difference(*frames).getbbox()
    assert diff and diff[0]>=box[0] and diff[1]>=box[1] and diff[2]<=box[2] and diff[3]<=box[3]
