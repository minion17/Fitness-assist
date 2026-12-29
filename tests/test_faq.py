import re
from collections import Counter
from pathlib import Path

from backend.bot import faq


def test_faq_content_is_complete_and_consistent():
    d = faq.data()
    items, topics = d["items"], {t["id"] for t in d["topics"]}
    assert len(items) >= 50 and len(topics) >= 8
    assert len({i["id"] for i in items}) == len(items) and {i["topic"] for i in faq.shown()} == topics
    assert all(len(i["q"]) <= 60 for i in faq.shown())  # a button in the chat holds no more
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
    assert faq.find("я простыл, можно тренироваться?") is q["Простыл. Тренироваться или лежать?"]
    assert faq.find("чем заменить гречку?") is None and faq.find("как дела?") is None and faq.find("что приготовить на ужин") is None


def test_every_bot_callback_prefix_is_used_once():
    """aiogram runs the first handler whose filter matches: two handlers on one prefix means the second never fires."""
    src = (Path(__file__).resolve().parents[1] / "backend" / "bot" / "chat.py").read_text(encoding="utf-8")
    prefixes = re.findall(r'callback_query\(F\.data\.startswith\("([a-z]+:)"\)\)', src)
    assert [p for p, n in Counter(prefixes).items() if n > 1] == []


def test_faq_topic_questions_do_not_steal_each_other():
    """Every entry must be found by its own question text (a regression net for keys that overlap)."""
    for i in faq.data()["items"]:
        assert faq.find(i["q"])["id"] == i["id"], i["q"]


def test_faq_api_serves_topics_and_answers(client, seeded):
    from tests.conftest import make_init_data

    h = {"Authorization": f"tma {make_init_data({'id': 424242, 'first_name': 'F'})}"}
    r = client.get("/api/faq", headers=h)
    assert r.status_code == 200
    d = r.json()
    assert 40 <= len(d["items"]) < len(faq.data()["items"]) and "Как похудеть?" not in {i["q"] for i in d["items"]}  # the textbook ones only answer in the chat
    assert any(i.get("src") for i in d["items"]) and {i["topic"] for i in d["items"]} <= {t["id"] for t in d["topics"]} and "keys" not in d["items"][0]
    assert client.get("/api/faq").status_code in (401, 403)


def test_pregnancy_and_birth_do_not_get_the_diet_answer():
    q = {i["id"]: i for i in faq.data()["items"]}
    assert faq.find("как похудеть после родов") is q[291] and faq.find("как похудеть при беременности?") is q[289]
    assert faq.find("как похудеть кормящей маме") is q[290] and faq.find("как похудеть?")["q"] == "Как похудеть?"


def test_change_habits_articles_are_source_backed_and_not_personal_medication_prescriptions():
    items = {i['id']: i for i in faq.shown() if i['topic'] == 'change_habits'}
    assert len(items) >= 8
    assert all(i['src'] and i['src_url'].startswith('https://') for i in items.values())
    assert faq.find('не могу бросить курить')['id'] == 501
    assert faq.find('помогает ли никоретта')['id'] == 502
    assert faq.find('резко бросить пить алкоголь')['id'] == 505
    assert faq.find('почему тянет на сладкое')['id'] == 507
    assert faq.find('потерял контроль над едой')['id'] == 508
    assert 'срочно' in items[506]['a'].lower()
    assert 'относительн' in items[502]['a'].lower()
    assert 'не доказывает' in items[507]['a'].lower()
    assert all('мг' not in i['a'] for i in items.values())
    assert items[502]['src_url'] in faq.render(items[502])


def test_training_guidance_is_in_the_shared_faq():
    answer = next(i for i in faq.shown() if i['id'] == 510)
    assert answer['topic'] == 'gym'
    assert answer['q'] == 'Как заниматься и прогрессировать?'
    assert 'размин' in answer['a'].lower() and 'нагрузк' in answer['a'].lower()
    assert faq.find(answer['q'])['id'] == 510
