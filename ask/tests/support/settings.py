"""Settings for tests: development defaults with a fixed IP hash key."""

from collections.abc import Mapping

from ask.platform.settings import Settings, load_settings

IP_HASH_KEY = "test-ip-hash-key-0123456789abcdef0123456789"
BASE_ENV: dict[str, str] = {
    "ENVIRONMENT": "test",
    "DATABASE_URL": "postgresql://ask:ask@127.0.0.1:1/app_ask",
    "IP_HASH_KEY": IP_HASH_KEY,
}


def make_settings(**env: str) -> Settings:
    merged: Mapping[str, str] = {**BASE_ENV, **env}
    return load_settings(merged)
