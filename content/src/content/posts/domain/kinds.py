"""Closed vocabularies of the posts domain."""

from enum import StrEnum


class Kind(StrEnum):
    """What a post is (ADR 0011).

    A new kind is a value here, its entry in `KIND_FIELDS` and its checks in `seo.checklist`.
    """

    ARTICLE = "article"
    NOTE = "note"
    SNIPPET = "snippet"
    TALK = "talk"
    LINK = "link"


class Lang(StrEnum):
    EN = "en"
    DE = "de"
    AR = "ar"


class Status(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"


# Kind-specific fields each kind may set. Anything else is rejected, so data stays clean per kind.
KIND_FIELDS: dict[Kind, frozenset[str]] = {
    Kind.ARTICLE: frozenset(),
    Kind.NOTE: frozenset(),
    Kind.SNIPPET: frozenset(),
    Kind.TALK: frozenset({"event_name", "event_date", "external_url", "slides_url", "video_url"}),
    Kind.LINK: frozenset({"external_url"}),
}

# Kinds whose page is the body itself; talks and links may be just their metadata.
KINDS_NEEDING_BODY = frozenset({Kind.ARTICLE, Kind.NOTE, Kind.SNIPPET})
