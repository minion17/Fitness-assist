"""Health data is encrypted before it reaches the database (152-ФЗ ст. 19): a copied database or backup shows no allergies, diagnoses or
supplements without HEALTH_KEY, which lives only in .env. Losing the key loses this data for good: keep a copy outside the server."""
import json
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import ARRAY, JSON, String, Text, TypeDecorator

from backend.core.config import settings

MARK = "enc1:"


@lru_cache(maxsize=1)
def _box(key: str) -> Fernet:
    return Fernet(key.encode())


def check_startup() -> None:
    """No plaintext health data in an instance connected to a real Telegram bot."""
    if not settings.health_key:
        if settings.bot_token:
            raise RuntimeError("HEALTH_KEY обязателен при настроенном BOT_TOKEN. Верни существующий ключ или создай новый для пустой базы.")
        return  # local synthetic development without a bot token
    try:
        _box(settings.health_key)
    except ValueError:
        # Never include the contents of the key in exceptions or logs.
        raise RuntimeError("Некорректный HEALTH_KEY в .env. Проверь сохранённый ключ.") from None


def seal(value) -> str:
    return MARK + _box(settings.health_key).encrypt(json.dumps(value, ensure_ascii=False).encode()).decode()


def is_sealed(raw) -> bool:
    return isinstance(raw, str) and raw.startswith(MARK)


def unseal(raw: str):
    if not settings.health_key:
        raise RuntimeError("В базе есть зашифрованные данные о здоровье, а HEALTH_KEY в .env пуст. Верни прежний ключ.")
    try:
        return json.loads(_box(settings.health_key).decrypt(raw[len(MARK):].encode()))
    except InvalidToken:
        raise RuntimeError("HEALTH_KEY в .env не подходит к данным о здоровье в базе. Верни прежний ключ.") from None


class _Sealed(TypeDecorator):
    """Without a key (a developer's computer) values stay as they were; rows written before the key are read as they are."""
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if not value:
            return value
        check_startup()
        return value if not settings.health_key else self.wrap(seal(value))

    def process_result_value(self, value, dialect):
        token = self.token(value)
        return unseal(token) if is_sealed(token) else value

    @staticmethod
    def wrap(token: str):
        return token

    @staticmethod
    def token(value):
        return value


class SealedJSON(_Sealed):
    impl = JSON


class SealedText(_Sealed):
    impl = Text


class SealedList(_Sealed):
    """A text[] column: the whole list becomes its only element."""
    impl = ARRAY(String)

    @staticmethod
    def wrap(token: str):
        return [token]

    @staticmethod
    def token(value):
        return value[0] if value and len(value) == 1 else None


COLUMNS = (("profiles", "allergies", "list"), ("profiles", "injury", "text"), ("meal_preferences", "allergies", "text"), ("saved_meal_plans", "payload", "json"),
           ("client_intakes", "data", "json"), ("health_diary_records", "labs", "json"), ("health_diary_records", "supplements", "json"),
           ("health_diary_records", "intakes", "json"))
AS_TEXT = {"list": "array_to_string({c}, '')", "text": "{c}", "json": "trim('\"' from {c}::text)"}


async def check_existing_key(conn) -> None:
    """Check existing ciphertext before either process can write using a replaced key."""
    from sqlalchemy import text

    check_startup()
    for table, column, kind in COLUMNS:
        flat = AS_TEXT[kind].format(c=column)
        if old := await conn.scalar(text(f"SELECT {flat} FROM {table} WHERE {flat} LIKE '{MARK}%' LIMIT 1")):
            unseal(old)


async def seal_old(conn) -> int:
    """At the API's start: rows written before the key get encrypted. A lost or changed key stops the start here, before anything is overwritten."""
    from sqlalchemy import text

    await check_existing_key(conn)
    done = 0
    for table, column, kind in COLUMNS:
        flat = AS_TEXT[kind].format(c=column)
        if not settings.health_key:
            continue
        rows = (await conn.execute(text(f"SELECT user_id, {column} FROM {table} WHERE {column} IS NOT NULL AND {flat} NOT LIKE '{MARK}%' "
                                        f"AND {flat} NOT IN ('', '[]', '{{}}', 'null') FOR UPDATE"))).all()
        for user_id, value in rows:
            value = json.loads(value) if kind == "json" and isinstance(value, str) else value  # a raw query returns json as text
            new = {"list": lambda v: [v], "text": str, "json": json.dumps}[kind](seal(value))
            await conn.execute(text(f"UPDATE {table} SET {column} = {'CAST(:v AS json)' if kind == 'json' else ':v'} WHERE user_id = :id"), {"v": new, "id": user_id})
        done += len(rows)
    return done
