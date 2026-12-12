"""Ask topics (design §7.1): a slug and a name per language, English required."""

import re
import uuid
from dataclasses import dataclass, replace
from datetime import datetime

LANGS = ("en", "de", "ar")
SLUG = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
MAX_SLUG = 60
MAX_NAME = 60
MAX_DESCRIPTION = 300


class InvalidTopicError(ValueError):
    def __init__(self, field: str, message: str) -> None:
        super().__init__(f"{field}: {message}")
        self.field = field
        self.message = message


@dataclass(frozen=True, slots=True)
class Translation:
    name: str
    description: str | None


def _slug(slug: str) -> str:
    if not SLUG.match(slug) or len(slug) > MAX_SLUG:
        raise InvalidTopicError(
            "slug", f"lowercase words joined by single hyphens, at most {MAX_SLUG} characters"
        )
    return slug


def _translations(raw: dict[str, Translation]) -> dict[str, Translation]:
    if "en" not in raw:
        raise InvalidTopicError("translations.en", "English is required")
    clean: dict[str, Translation] = {}
    for lang, t in raw.items():
        if lang not in LANGS:
            raise InvalidTopicError(f"translations.{lang}", "languages are en, de and ar")
        name = t.name.strip()
        if not name or len(name) > MAX_NAME:
            raise InvalidTopicError(f"translations.{lang}.name", f"1 to {MAX_NAME} characters")
        description = (t.description or "").strip() or None
        if description is not None and len(description) > MAX_DESCRIPTION:
            raise InvalidTopicError(
                f"translations.{lang}.description", f"at most {MAX_DESCRIPTION} characters"
            )
        clean[lang] = Translation(name, description)
    return clean


@dataclass(frozen=True, slots=True)
class Topic:
    id: uuid.UUID
    slug: str
    translations: dict[str, Translation]
    created_at: datetime
    updated_at: datetime

    @classmethod
    def create(cls, *, slug: str, translations: dict[str, Translation], now: datetime) -> Topic:
        return cls(uuid.uuid7(), _slug(slug), _translations(translations), now, now)

    def update(self, *, slug: str, translations: dict[str, Translation], now: datetime) -> Topic:
        return replace(self, slug=_slug(slug), translations=_translations(translations), updated_at=now)

    def in_lang(self, lang: str) -> Translation:
        return self.translations.get(lang) or self.translations["en"]
