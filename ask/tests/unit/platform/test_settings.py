import pytest

from ask.platform.settings import SettingsError, load_settings
from tests.support.settings import BASE_ENV, make_settings


def test_defaults_match_the_platform_contract() -> None:
    s = make_settings()
    assert s.auth_issuer == "https://auth.sayedstack.com"
    assert s.auth_jwks_url == "https://auth.sayedstack.com/jwks.json"
    assert s.api_audience == "https://api.sayedstack.com"
    assert s.internal_audience == "https://api.sayedstack.com/internal"
    assert s.content_api_url == "http://content:8000/content/v1"
    assert s.dashboard_url == "https://dashboard.sayedstack.com"
    assert s.cors_allowed_origins == [
        "https://ask.sayedstack.com",
        "https://dashboard.sayedstack.com",
        "https://sayedstack.com",
    ]
    assert s.telegram_bot_token is None


@pytest.mark.parametrize(
    "raw",
    [
        "postgres://u:p@postgres:5432/app_ask",
        "postgresql://u:p@postgres:5432/app_ask?sslmode=disable",
        "postgresql+asyncpg://u:p@postgres:5432/app_ask",
    ],
)
def test_database_url_normalised_to_asyncpg(raw: str) -> None:
    s = make_settings(DATABASE_URL=raw)
    assert s.sqlalchemy_url == "postgresql+asyncpg://u:p@postgres:5432/app_ask"


def test_comma_separated_origins() -> None:
    s = make_settings(CORS_ALLOWED_ORIGINS="https://a.test, https://b.test")
    assert s.cors_allowed_origins == ["https://a.test", "https://b.test"]


def test_settings_require_ip_hash_key() -> None:
    env = {k: v for k, v in BASE_ENV.items() if k != "IP_HASH_KEY"}
    with pytest.raises(SettingsError, match="IP_HASH_KEY"):
        load_settings(env)
    with pytest.raises(SettingsError, match="IP_HASH_KEY"):
        load_settings({**BASE_ENV, "IP_HASH_KEY": "x" * 31})


def test_settings_telegram_both_or_neither() -> None:
    with pytest.raises(SettingsError, match="TELEGRAM_CHAT_ID"):
        load_settings({**BASE_ENV, "TELEGRAM_BOT_TOKEN": "123:abc"})
    with pytest.raises(SettingsError, match="TELEGRAM_BOT_TOKEN"):
        load_settings({**BASE_ENV, "TELEGRAM_CHAT_ID": "42"})
    s = make_settings(TELEGRAM_BOT_TOKEN="123:abc", TELEGRAM_CHAT_ID="42")
    assert s.telegram_bot_token is not None
    assert s.telegram_chat_id == "42"


def test_production_requires_https_issuer() -> None:
    with pytest.raises(SettingsError, match="AUTH_ISSUER"):
        load_settings({**BASE_ENV, "ENVIRONMENT": "production", "AUTH_ISSUER": "http://auth.test"})


def test_limits_are_configurable_with_defaults() -> None:
    s = make_settings(LIMIT_THREADS_PER_HOUR="2")
    assert s.limit_threads_per_hour == 2
    assert s.limit_threads_per_day == 20
    assert s.limit_messages_per_day == 60
    assert s.limit_pending_member == 3
    assert s.limit_pending_anonymous == 5


def test_all_problems_listed_at_once() -> None:
    with pytest.raises(SettingsError) as exc:
        load_settings({"ENVIRONMENT": "nope", "LOG_LEVEL": "loud"})
    message = str(exc.value)
    for name in ("ENVIRONMENT", "LOG_LEVEL", "DATABASE_URL", "IP_HASH_KEY"):
        assert name in message


def test_secrets_are_not_printed() -> None:
    s = make_settings(TELEGRAM_BOT_TOKEN="tg_secret_value", TELEGRAM_CHAT_ID="42")
    assert "tg_secret_value" not in repr(s)
    assert "test-ip-hash-key" not in repr(s)
