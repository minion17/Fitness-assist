from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # absolute path: works no matter which folder the bot/server is started from
    model_config = SettingsConfigDict(env_file=Path(__file__).resolve().parents[2] / ".env", extra="ignore")

    bot_token: str = ""
    old_bot_token: str = ""  # the bot before the move to a new username: it only redirects to the new one (bot/moved.py)
    economy_v2: bool = False  # local disposable database preview only
    academy_preview: bool = False  # requires economy preview and disposable loopback DB
    dev_auth: bool = False  # sign-in without Telegram for a developer's own computer; see core/dev_auth.py (refuses to start next to a real token/URL/database)
    # Only dedicated Telegram test network, never production payments.
    stars_test_network: bool = False
    stars_test_checkout: bool = False
    stars_test_users: str = ""
    stars_monthly_price: int = 0
    stars_yearly_price: int = 0
    bot_proxy: str = ""
    bot_username: str = ""
    admin_ids: str = ""
    pg_dump: str = ""  # path to pg_dump if it isn't found automatically (daily backups)
    backups: bool = True  # daily database backup into backups/ (off in tests)
    off_sync: bool = True  # background copy of Russian products from Open Food Facts (off in tests)  # Telegram ids (comma-separated) allowed to use /stats  # for invite links; normally the bot writes it to .bot_username itself  # e.g. socks5://127.0.0.1:1080 if Telegram is blocked
    webapp_url: str = "http://localhost:5173"
    privacy_url: str = ""  # a policy published elsewhere; empty = our own /legal/privacy
    # who processes the data: shown in the documents at /legal/... (backend/api/legal.py); empty = nothing is published yet
    require_legal_documents: bool = False  # set true before production rollout; refuses to start without an operator
    operator_name: str = ""
    operator_inn: str = ""
    operator_address: str = ""
    operator_email: str = ""
    hosting: str = ""  # the hosting company and the country of the server
    health_key: str = ""  # encrypts health data in the database (core/sealed.py); the deploy script makes it
    database_url: str = "postgresql+asyncpg://fitness:fitness@localhost:5432/fitness"
    # initData older than this is rejected (replay protection)
    init_data_max_age: int = 86400
    cors_origins: str = "*"
    # AI (Claude API). Without a key the AI features answer 503 and the rest of the app works.
    anthropic_api_key: str = ""
    ai_model: str = "claude-haiku-5-5"
    ai_daily_limit: int = 30  # AI requests per user per day (cost guard)
    speech_model: str = "small"  # Whisper model for voice input, run on this server (core/speech.py); empty turns voice off

    @field_validator("dev_auth", mode="before")
    @classmethod
    def _empty_is_off(cls, v):  # `.env` copied from .env.example has an empty `DEV_AUTH=`
        return False if v == "" else v


settings = Settings()
