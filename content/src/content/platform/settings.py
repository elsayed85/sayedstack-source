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

# The site's article components (profile/docs/WRITING.md). Posts may use only these (ADR 0011).
DEFAULT_MDX_COMPONENTS = frozenset(
    {
        "Accordion", "Callout", "Chart", "CodeTabs", "Comparison", "DefinitionList", "Equation", "Figure",
        "GitHubCode", "IconCard", "InlineMath", "KeyTakeaways", "LinkCard", "MermaidDiagram", "MetricGrid",
        "PullQuote", "Sources", "Steps", "VideoEmbed",
    }
)  # fmt: skip


class SettingsError(Exception):
    """Raised when the environment does not describe a runnable service."""


def _split_csv(value: Any) -> Any:
    if isinstance(value, str):
        return [part.strip() for part in value.split(",") if part.strip()]
    return value


CsvList = Annotated[list[str], BeforeValidator(_split_csv)]
CsvSet = Annotated[frozenset[str], BeforeValidator(_split_csv)]


class Settings(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore", populate_by_name=True)

    environment: Literal["production", "development", "test"] = Field("production", alias="ENVIRONMENT")
    database_url: str = Field(alias="DATABASE_URL", min_length=1)
    http_port: int = Field(8000, alias="HTTP_PORT", ge=1, le=65535)
    log_level: Literal["debug", "info", "warning", "error"] = Field("info", alias="LOG_LEVEL")

    auth_issuer: str = Field("https://auth.sayedstack.com", alias="AUTH_ISSUER")
    auth_jwks_url_override: str | None = Field(None, alias="AUTH_JWKS_URL")
    api_audience: str = Field("https://api.sayedstack.com", alias="API_AUDIENCE")
    cors_allowed_origins: CsvList = Field(
        default_factory=lambda: ["https://dashboard.sayedstack.com", "https://sayedstack.com"],
        alias="CORS_ALLOWED_ORIGINS",
    )

    media_storage: Literal["r2", "local"] = Field("r2", alias="MEDIA_STORAGE")
    media_public_base_url: str = Field("https://media.sayedstack.com", alias="MEDIA_PUBLIC_BASE_URL")
    media_local_dir: str = Field("var/media", alias="MEDIA_LOCAL_DIR")
    media_max_bytes: int = Field(5 * 1024 * 1024, alias="MEDIA_MAX_BYTES", gt=0)
    r2_endpoint: str | None = Field(None, alias="R2_ENDPOINT")
    r2_bucket: str | None = Field(None, alias="R2_BUCKET")
    r2_access_key_id: SecretStr | None = Field(None, alias="R2_ACCESS_KEY_ID")
    r2_secret_access_key: SecretStr | None = Field(None, alias="R2_SECRET_ACCESS_KEY")

    mdx_components: CsvSet = Field(DEFAULT_MDX_COMPONENTS, alias="MDX_COMPONENTS")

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
        if self.media_storage == "r2":
            for alias in ("R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"):
                if not getattr(self, alias.lower()):
                    problems.append(f"{alias}: required when MEDIA_STORAGE=r2")
        if self.environment == "production":
            if self.media_storage != "r2":
                problems.append("MEDIA_STORAGE: must be r2 in production")
            for alias in ("AUTH_ISSUER", "MEDIA_PUBLIC_BASE_URL"):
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
