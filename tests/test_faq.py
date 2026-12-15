import re
from collections import Counter
from pathlib import Path

from backend.bot import faq


def test_faq_content_is_complete_and_consistent():
    d = faq.data()
    items, topics = d["items"], {t["id"] for t in d["topics"]}
    assert len(items) >= 50 and len(topics) >= 8
    assert len({i["id"] for i in items}) == len(items) and {i["topic"] for i in items} == topics
    for i in items:
        assert i["q"].endswith("?") and 100 < len(i["a"]) < 700 and "<" not in i["a"] + i["q"]  # one message, plain text
        assert i["keys"] and all(k == k.lower() and len(k) >= 5 for k in i["keys"]), i["q"]
    assert all(c == 1 for c in Counter(i["q"] for i in items).values())


def test_faq_finds_the_right_answer_and_leaves_the_rest_to_nex():
    q = {i["q"]: i for i in faq.data()["items"]}
    assert faq.find("Как набрать массу?") is q["Как набрать мышечную массу?"]
    assert faq.find("сколько белка мне надо в день") is q["Сколько белка нужно, чтобы расти?"]
    assert faq.find("Почему вес стоит на месте уже две недели?") is q["Почему вес стоит на месте?"]
    assert faq.find("помогает ли креатин") is q["Помогает ли креатин?"]
    assert faq.find("чем заменить гречку?") is None and faq.find("как дела?") is None and faq.find("что приготовить на ужин") is None


def test_every_bot_callback_prefix_is_used_once():
    """aiogram runs the first handler whose filter matches: two handlers on one prefix means the second never fires."""
    src = (Path(__file__).resolve().parents[1] / "backend" / "bot" / "chat.py").read_text(encoding="utf-8")
    prefixes = re.findall(r'callback_query\(F\.data\.startswith\("([a-z]+:)"\)\)', src)
    assert [p for p, n in Counter(prefixes).items() if n > 1] == []
