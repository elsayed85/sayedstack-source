"""Configuration from environment variables, validated once at startup (fail fast, list every problem)."""

from collections.abc import Mapping
from typing import Annotated, Any, Literal, Self
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    SecretStr,
    ValidationError,
    model_validator,
)


class SettingsError(Exception):
    """Raised when the environment does not describe a runnable service."""


def _split_csv(value: Any) -> Any:
    if isinstance(value, str):
        return [part.strip() for part in value.split(",") if part.strip()]
    return value


CsvList = Annotated[list[str], BeforeValidator(_split_csv)]


class Settings(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore", populate_by_name=True)

    environment: Literal["production", "development", "test"] = Field("production", alias="ENVIRONMENT")
    database_url: str = Field(alias="DATABASE_URL", min_length=1)
    http_port: int = Field(8000, alias="HTTP_PORT", ge=1, le=65535)
    log_level: Literal["debug", "info", "warning", "error"] = Field("info", alias="LOG_LEVEL")

    auth_issuer: str = Field("https://auth.sayedstack.com", alias="AUTH_ISSUER")
    auth_jwks_url_override: str | None = Field(None, alias="AUTH_JWKS_URL")
    api_audience: str = Field("https://api.sayedstack.com", alias="API_AUDIENCE")
    internal_audience: str = Field("https://api.sayedstack.com/internal", alias="INTERNAL_AUDIENCE")
    cors_allowed_origins: CsvList = Field(
        default_factory=lambda: [
            "https://ask.sayedstack.com",
            "https://dashboard.sayedstack.com",
            "https://sayedstack.com",  # the inline "Ask about this post" box (ADR 0019)
        ],
        alias="CORS_ALLOWED_ORIGINS",
    )

    content_api_url: str = Field("http://content:8000/content/v1", alias="CONTENT_API_URL")
    content_timeout_seconds: float = Field(2.0, alias="CONTENT_TIMEOUT_SECONDS", gt=0, le=10)
    dashboard_url: str = Field("https://dashboard.sayedstack.com", alias="DASHBOARD_URL")

    ip_hash_key: SecretStr = Field(alias="IP_HASH_KEY")
    telegram_bot_token: SecretStr | None = Field(None, alias="TELEGRAM_BOT_TOKEN")
    telegram_chat_id: str | None = Field(None, alias="TELEGRAM_CHAT_ID")

    # Abuse limits (ADR 0019 starting values).
    limit_threads_per_hour: int = Field(5, alias="LIMIT_THREADS_PER_HOUR", ge=1)
    limit_threads_per_day: int = Field(20, alias="LIMIT_THREADS_PER_DAY", ge=1)
    limit_messages_per_day: int = Field(60, alias="LIMIT_MESSAGES_PER_DAY", ge=1)
    limit_pending_member: int = Field(3, alias="LIMIT_PENDING_MEMBER", ge=1)
    limit_pending_anonymous: int = Field(5, alias="LIMIT_PENDING_ANONYMOUS", ge=1)

    @property
    def auth_jwks_url(self) -> str:
        return self.auth_jwks_url_override or f"{self.auth_issuer.rstrip('/')}/jwks.json"

    @property
    def sqlalchemy_url(self) -> str:
        """DATABASE_URL in SQLAlchemy's asyncpg form.

        libpq's `sslmode` is dropped: asyncpg does not accept it, and the database is reached over the private
        Docker network.
        """
        parts = urlsplit(self.database_url)
        query = urlencode([(k, v) for k, v in parse_qsl(parts.query) if k != "sslmode"])
        return urlunsplit(("postgresql+asyncpg", parts.netloc, parts.path, query, parts.fragment))

    @model_validator(mode="after")
    def _check_combinations(self) -> Self:
        problems: list[str] = []
        if urlsplit(self.database_url).scheme not in {"postgres", "postgresql", "postgresql+asyncpg"}:
            problems.append("DATABASE_URL: must be a postgres:// or postgresql:// URL")
        if len(self.ip_hash_key.get_secret_value().encode()) < 32:
            problems.append("IP_HASH_KEY: must be at least 32 bytes")
        if self.telegram_bot_token and not self.telegram_chat_id:
            problems.append("TELEGRAM_CHAT_ID: required when TELEGRAM_BOT_TOKEN is set")
        if self.telegram_chat_id and not self.telegram_bot_token:
            problems.append("TELEGRAM_BOT_TOKEN: required when TELEGRAM_CHAT_ID is set")
        if self.environment == "production":
            for alias in ("AUTH_ISSUER", "DASHBOARD_URL"):
                if not getattr(self, alias.lower()).startswith("https://"):
                    problems.append(f"{alias}: must use https in production")
        if problems:
            raise ValueError("; ".join(problems))
        return self


def load_settings(env: Mapping[str, str]) -> Settings:
    """Validate `env` (normally `os.environ`). Raises SettingsError naming every problem."""
    try:
        return Settings.model_validate(dict(env))
    except ValidationError as exc:
        lines = []
        for error in exc.errors():
            field = ".".join(str(part) for part in error["loc"])
            msg = error["msg"].removeprefix("Value error, ")
            lines.append(f"{field}: {msg}" if field else msg)
        raise SettingsError("invalid configuration:\n  " + "\n  ".join(lines)) from None
