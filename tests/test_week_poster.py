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
