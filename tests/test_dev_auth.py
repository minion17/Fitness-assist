"""The sign-in without Telegram must stay locked unless every condition holds."""
import pytest
from starlette.requests import Request

from backend.core import dev_auth
from backend.core.config import settings


def req(host="localhost:8000", peer=("127.0.0.1", 5000), **headers):
    raw = [(b"host", host.encode())] + [(k.lower().encode(), v.encode()) for k, v in headers.items()]
    return Request({"type": "http", "headers": raw, "client": peer, "method": "GET", "path": "/", "query_string": b""})


@pytest.fixture
def dev(monkeypatch):
    monkeypatch.setattr(settings, "dev_auth", True)


def test_not_a_dev_sign_in_is_left_to_telegram(dev):
    assert dev_auth.dev_user("auth_date=1&hash=x", req()) is None


def test_off_by_default():
    with pytest.raises(ValueError):
        dev_auth.dev_user("dev=-1", req())


def test_works_on_this_computer(dev):
    assert dev_auth.dev_user("dev=-1", req())["id"] == -1
    assert dev_auth.dev_user("dev=-3", req("127.0.0.1:8000", ("::1", 1)))["id"] == -3


@pytest.mark.parametrize("kw", [
    {"host": "abc.trycloudflare.com"}, {"peer": ("203.0.113.5", 1)},
    {"X-Forwarded-For": "1.2.3.4"}, {"Cf-Connecting-Ip": "1.2.3.4"}, {"Forwarded": "for=1.2.3.4"}, {"X-Real-Ip": "1.2.3.4"},
])
def test_refused_through_a_tunnel_or_from_elsewhere(dev, kw):
    with pytest.raises(ValueError):
        dev_auth.dev_user("dev=-1", req(**kw))


@pytest.mark.parametrize("uid", ["dev=1", "dev=0", "dev=-5000", "dev=x", "dev=777000111", "dev="])
def test_only_negative_ids(dev, uid):
    with pytest.raises(ValueError):
        dev_auth.dev_user(uid, req())


def test_through_the_api_it_is_refused_from_a_test_client(dev, client):  # the test client's peer is not loopback
    assert client.post("/api/bootstrap", headers={"Authorization": "tma dev=-1"}).status_code == 401


@pytest.mark.parametrize("field,value", [("bot_token", "123:real"), ("webapp_url", "https://x.trycloudflare.com"), ("database_url", "postgresql+asyncpg://u:p@db.example.com/x")])
def test_server_will_not_start_next_to_a_real_instance(monkeypatch, field, value):
    monkeypatch.setattr(settings, "dev_auth", True)
    for f, v in (("bot_token", ""), ("webapp_url", "http://localhost:8000"), ("database_url", "postgresql+asyncpg://f:f@localhost/x"), (field, value)):
        monkeypatch.setattr(settings, f, v)
    with pytest.raises(RuntimeError):
        dev_auth.check_startup()


def test_a_clean_local_setup_starts(monkeypatch):
    for f, v in (("dev_auth", True), ("bot_token", ""), ("webapp_url", "http://localhost:8000"), ("database_url", "postgresql+asyncpg://f:f@localhost/x")):
        monkeypatch.setattr(settings, f, v)
    dev_auth.check_startup()
