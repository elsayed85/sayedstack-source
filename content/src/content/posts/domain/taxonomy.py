"""Topics and series (ADR 0011): curated, translated groupings of posts."""

import unicodedata
import uuid
from dataclasses import dataclass, replace
from datetime import datetime
from typing import Self

from content.posts.domain.errors import FieldProblem, InvalidPostError
from content.posts.domain.kinds import Lang
from content.posts.domain.rules import MAX_SLUG, SLUG

MAX_NAME = 80
MAX_TERM_DESCRIPTION = 300


@dataclass(frozen=True, slots=True)
class Translation:
    name: str
    description: str = ""


def _clean(text: str) -> str:
    return " ".join(unicodedata.normalize("NFC", text).split())


def _validated(slug: str, translations: dict[Lang, Translation]) -> tuple[str, dict[Lang, Translation]]:
    slug = slug.strip()
    cleaned = {
        lang: Translation(_clean(t.name), _clean(t.description))
        for lang, t in translations.items()
        if _clean(t.name) or _clean(t.description)
    }
    problems: list[FieldProblem] = []
    if not SLUG.match(slug) or len(slug) > MAX_SLUG:
        problems.append(
            FieldProblem("slug", "slug-format", "Use lowercase letters, digits and single hyphens.")
        )
    if Lang.EN not in cleaned:
        problems.append(
            FieldProblem("translations.en", "translation-missing", "An English name is required.")
        )
    for lang, t in cleaned.items():
        if not t.name or len(t.name) > MAX_NAME:
            problems.append(
                FieldProblem(f"translations.{lang}.name", "text-length", f"1 to {MAX_NAME} characters.")
            )
        if len(t.description) > MAX_TERM_DESCRIPTION:
            problems.append(
                FieldProblem(
                    f"translations.{lang}.description",
                    "text-length",
                    f"At most {MAX_TERM_DESCRIPTION} characters.",
                )
            )
    if problems:
        raise InvalidPostError(problems)
    return slug, cleaned


@dataclass(frozen=True, slots=True)
class Term:
    """A topic or a series: a slug shared by every language plus a name and description per language."""

    id: uuid.UUID
    slug: str
    translations: dict[Lang, Translation]
    created_at: datetime
    updated_at: datetime

    @classmethod
    def create(
        cls, *, id: uuid.UUID, slug: str, translations: dict[Lang, Translation], now: datetime
    ) -> Self:
        slug, translations = _validated(slug, translations)
        return cls(id=id, slug=slug, translations=translations, created_at=now, updated_at=now)

    def revise(self, *, slug: str, translations: dict[Lang, Translation], now: datetime) -> Self:
        slug, translations = _validated(slug, translations)
        return replace(self, slug=slug, translations=translations, updated_at=now)

    def text(self, lang: Lang) -> Translation:
        """The translation for `lang`, falling back to English."""
        return self.translations.get(lang) or self.translations[Lang.EN]


class Topic(Term):
    """A subject posts are about. A post has one to three."""


class Series(Term):
    """An ordered group of posts; each post holds its position."""
