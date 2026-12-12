"""Settings for tests: development defaults with local media."""

from collections.abc import Mapping

from content.platform.settings import Settings, load_settings

BASE_ENV: dict[str, str] = {
    "ENVIRONMENT": "test",
    "DATABASE_URL": "postgresql://content:content@127.0.0.1:1/app_content",
    "MEDIA_STORAGE": "local",
    "MEDIA_LOCAL_DIR": "/tmp/content-test-media",
    "MEDIA_PUBLIC_BASE_URL": "https://media.example.test",
}


def make_settings(**env: str) -> Settings:
    merged: Mapping[str, str] = {**BASE_ENV, **env}
    return load_settings(merged)
