"""Ready answers to the questions people ask most («как набрать массу?»), from content/faq/faq.json.
They cost nothing: a free-text question that matches one is answered here before Nex (and its daily AI quota) is asked.
/faq and the app list them by topic, except `basic` ones («как похудеть?»): those only answer a typed question. Edit the JSON to change or add an answer: `keys` are lower-case pieces of the words a person types."""
import json
import re
from functools import cache
from pathlib import Path

PATH = Path(__file__).resolve().parents[2] / "content" / "faq" / "faq.json"
MIN_SCORE = 5  # the length of the keys that matched; a lone short word never answers for a whole question


@cache
def data() -> dict:
    return json.loads(PATH.read_text(encoding="utf-8"))


def shown() -> list[dict]:
    """What a person browses: the questions worth opening, not the textbook ones."""
    return [i for i in data()["items"] if not i.get("basic")]


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower().replace("ё", "е")).strip(" ?!.")


def find(text: str) -> dict | None:
    """The best answer for a typed question, or None when nothing fits well enough (then Nex answers)."""
    t = norm(text)
    best, top = None, MIN_SCORE - 1
    for item in data()["items"]:
        score = sum(len(k) for k in {*item["keys"], norm(item["q"])} if k in t)  # the question itself is a key: a tapped/pasted question always lands
        if score > top:
            best, top = item, score
    return best


def render(item: dict, mine: str | None = None) -> str:
    """`mine`: the same answer in the person's own numbers (backend/api/faq_personal.py)."""
    return f"{item['q']}\n\n{item['a']}" + (f"\n\n👤 Для тебя: {mine}" if mine else "") + (f"\n\nИсточник: {item['src']}" if item.get("src") else "") + (f"\n{item['src_url']}" if item.get("src_url") else "")
