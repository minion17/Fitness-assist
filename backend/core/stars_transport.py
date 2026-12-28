"""Test-only Telegram Stars configuration. Production sales remain disabled."""
from sqlalchemy.engine import make_url
from backend.core.config import settings
from backend.core.star_billing import Offers


def test_users() -> frozenset[int]:
    return frozenset(int(v.strip()) for v in settings.stars_test_users.split(",") if v.strip())


def check_startup() -> None:
    if settings.stars_test_checkout and not settings.stars_test_network:
        raise RuntimeError("Stars checkout requires Telegram test network")
    if not settings.stars_test_network:
        return
    if (not settings.bot_token or settings.old_bot_token or settings.dev_auth
            or not (make_url(settings.database_url).database or "").endswith("_stars_test")):
        raise RuntimeError("Stars test network requires separate *_stars_test database and test bot")
    if settings.stars_test_checkout:
        from backend.api import legal
        if not legal.ready() or not test_users() or any(i <= 0 for i in test_users()):
            raise RuntimeError("Stars test checkout requires legal documents and explicit test users")
        try:
            offers().resolve("pro_30")
            offers().resolve("pro_365")
        except ValueError:
            raise RuntimeError("configure both Stars test prices explicitly") from None


def offers() -> Offers:
    return Offers(settings.stars_monthly_price, settings.stars_yearly_price)


def network_enabled() -> bool:
    if not settings.stars_test_network:
        return False
    check_startup()
    return True


def checkout_enabled() -> bool:
    return network_enabled() and settings.stars_test_checkout


def eligible(user) -> bool:
    from backend.api import legal
    from backend.core.alerts import admin_ids
    return (checkout_enabled() and user.telegram_id in test_users()
            and user.telegram_id not in admin_ids()
            and legal.ready() and legal.agreed(user))
