"""Validation of Telegram Mini App initData.

https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
"""
import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl


class InitDataError(ValueError):
    pass


def validate_init_data(init_data: str, bot_token: str, max_age: int = 86400) -> dict:
    """Return parsed initData (with `user` decoded) or raise InitDataError."""
    if not init_data or not bot_token:
        raise InitDataError("empty initData or bot token")

    try:
        fields = parse_qsl(init_data, keep_blank_values=True, strict_parsing=True, max_num_fields=100)
    except ValueError as exc:
        raise InitDataError("invalid query") from exc
    pairs = dict(fields)
    if len(fields) != len(pairs):
        raise InitDataError("duplicate initData field")
    received_hash = pairs.pop("hash", None)
    if not received_hash or len(received_hash) != 64 or any(c not in "0123456789abcdef" for c in received_hash):
        raise InitDataError("hash missing or invalid")

    check_string = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    expected = hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, received_hash):
        raise InitDataError("bad signature")

    try:
        auth_date = int(pairs.get("auth_date", "0"))
    except (ValueError,TypeError) as exc:
        raise InitDataError("invalid auth_date") from exc
    now = time.time()
    if auth_date <= 0 or auth_date > now + 300:
        raise InitDataError("invalid auth_date")
    if max_age and now - auth_date > max_age:
        raise InitDataError("initData expired")

    try:
        user = json.loads(pairs.get("user","null"))
    except (ValueError,TypeError) as exc:
        raise InitDataError("invalid user") from exc
    uid=user.get("id") if isinstance(user,dict) else None
    if type(uid) is not int or not 1<=uid<=2**53-1:
        raise InitDataError("invalid user id")
    pairs["user"]=user
    return pairs

