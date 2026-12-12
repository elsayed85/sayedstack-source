import pytest

from content.platform.settings import SettingsError, load_settings
from tests.support.settings import BASE_ENV, make_settings

R2_ENV = {
    "MEDIA_STORAGE": "r2",
    "R2_ENDPOINT": "https://account.r2.example.test",
    "R2_BUCKET": "media",
    "R2_ACCESS_KEY_ID": "key-id",
    "R2_SECRET_ACCESS_KEY": "key-secret",
}


def test_defaults_match_the_platform_contract() -> None:
    s = make_settings()
    assert s.auth_issuer == "https://auth.sayedstack.com"
    assert s.auth_jwks_url == "https://auth.sayedstack.com/jwks.json"
    assert s.api_audience == "https://api.sayedstack.com"
    assert s.media_max_bytes == 5 * 1024 * 1024
    assert "Callout" in s.mdx_components


@pytest.mark.parametrize(
    "raw",
    [
        "postgres://u:p@postgres:5432/app_content",
        "postgresql://u:p@postgres:5432/app_content?sslmode=disable",
        "postgresql+asyncpg://u:p@postgres:5432/app_content",
    ],
)
def test_database_url_normalised_to_asyncpg(raw: str) -> None:
    s = make_settings(DATABASE_URL=raw)
    assert s.sqlalchemy_url == "postgresql+asyncpg://u:p@postgres:5432/app_content"


def test_comma_separated_lists() -> None:
    s = make_settings(CORS_ALLOWED_ORIGINS="https://a.test, https://b.test", MDX_COMPONENTS="Callout,Figure")
    assert s.cors_allowed_origins == ["https://a.test", "https://b.test"]
    assert s.mdx_components == frozenset({"Callout", "Figure"})


def test_production_requires_r2() -> None:
    env = {**BASE_ENV, "ENVIRONMENT": "production", "MEDIA_STORAGE": "r2"}
    with pytest.raises(SettingsError) as exc:
        load_settings(env)
    message = str(exc.value)
    for name in (
        "R2_ENDPOINT",
        "R2_BUCKET",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
    ):
        assert name in message


def test_production_refuses_local_media() -> None:
    with pytest.raises(SettingsError, match="MEDIA_STORAGE"):
        load_settings({**BASE_ENV, "ENVIRONMENT": "production"})


def test_production_needs_no_github_token() -> None:
    s = load_settings({**BASE_ENV, **R2_ENV, "ENVIRONMENT": "production"})
    assert s.environment == "production"
    assert not hasattr(s, "github_dispatch_token")


def test_all_problems_listed_at_once() -> None:
    with pytest.raises(SettingsError) as exc:
        load_settings({"ENVIRONMENT": "nope", "LOG_LEVEL": "loud"})
    message = str(exc.value)
    assert "ENVIRONMENT" in message
    assert "LOG_LEVEL" in message
    assert "DATABASE_URL" in message


def test_secrets_are_not_printed() -> None:
    s = make_settings(**{**R2_ENV, "R2_SECRET_ACCESS_KEY": "r2_secret_value"})
    assert "r2_secret_value" not in repr(s)
    assert s.r2_secret_access_key is not None
    assert s.r2_secret_access_key.get_secret_value() == "r2_secret_value"
