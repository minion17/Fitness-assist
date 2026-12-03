"""Sign-in without Telegram, for a developer who runs the project on their own computer (DEV_AUTH=1 in .env).

Several independent locks, each one enough to refuse:
- off unless DEV_AUTH is set, and the server refuses to START with it when anything looks like a real instance:
  a BOT_TOKEN, a WEBAPP_URL or a DATABASE_URL that is not on this computer;
- a request is accepted only from the loopback address, addressed to localhost, with no proxy/tunnel headers
  (a tunnel connects from localhost too, but it brings its own Host and forwarding headers);
- the account is always a NEGATIVE id: Telegram ids are positive, so it can never be a real user or an admin.
"""
from urllib.parse import urlparse

from fastapi import Request

from backend.core.config import settings

LOCAL = {"localhost", "127.0.0.1", "::1", "[::1]"}
PROXY_HEADERS = ("x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "forwarded", "x-real-ip", "via", "cf-connecting-ip", "cf-ray", "x-tuna-request-id")


def check_startup() -> None:
    """Called when the server starts: DEV_AUTH next to anything non-local is a misconfiguration, not a warning."""
    if not settings.dev_auth:
        return
    problems = []
    if settings.bot_token:
        problems.append("BOT_TOKEN задан — это настоящий экземпляр, оставь токен пустым")
    for name, url in (("WEBAPP_URL", settings.webapp_url), ("DATABASE_URL", settings.database_url)):
        if (urlparse(url).hostname or "") not in LOCAL:
            problems.append(f"{name} указывает не на этот компьютер: {urlparse(url).hostname}")
    if problems:
        raise RuntimeError("DEV_AUTH=1 отказ запуска: " + "; ".join(problems))


def dev_user(init_data: str, request: Request) -> dict | None:
    """The developer account for `dev=-N` initData, or None when this is not a dev sign-in. Raises ValueError when it is
    one but a lock refuses it."""
    if not init_data.startswith("dev="):
        return None
    if not settings.dev_auth:
        raise ValueError("DEV_AUTH is off")
    host = urlparse("//" + (request.headers.get("host") or "")).hostname or ""
    if (request.client.host if request.client else "") not in ("127.0.0.1", "::1") or host not in LOCAL:
        raise ValueError("only from this computer")
    if any(h in request.headers for h in PROXY_HEADERS):
        raise ValueError("not through a proxy or tunnel")
    try:
        uid = int(init_data[4:])
    except ValueError:
        raise ValueError("bad id") from None
    if not -1000 <= uid <= -1:
        raise ValueError("dev id must be between -1000 and -1")
    return {"id": uid, "first_name": "Dev", "username": f"dev{-uid}", "language_code": "ru"}
