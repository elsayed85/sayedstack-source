"""The Post aggregate: editable content plus lifecycle (draft ⇄ published), revision and author."""

import unicodedata
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field, fields, replace
from datetime import date, datetime, timedelta

from content.posts.domain.errors import (
    IllegalTransitionError,
    InvalidPostError,
    PostRuleViolationError,
    PublishBlockedError,
    RevisionConflictError,
    SeriesOrderMismatchError,
)
from content.posts.domain.kinds import Kind, Lang, Status
from content.posts.domain.mdx import reading_minutes
from content.posts.domain.rules import ContentRules, validate_content
from content.posts.domain.seo import ImageInfo, Level, checklist

# Allow for clock skew between the dashboard and the server when backdating "now".
FUTURE_TOLERANCE = timedelta(seconds=5)


@dataclass(frozen=True, slots=True)
class Cover:
    url: str
    alt: str = ""
    credit: str | None = None
    caption: str | None = None


@dataclass(frozen=True, slots=True)
class Seo:
    """Search and sharing metadata. Empty title/description fall back to the post's own."""

    title: str | None = None
    description: str | None = None
    social_image_url: str | None = None
    social_image_alt: str | None = None
    canonical_url: str | None = None
    noindex: bool = False


@dataclass(frozen=True, slots=True)
class KindFields:
    """Fields only some kinds use (`kinds.KIND_FIELDS`)."""

    external_url: str | None = None
    event_name: str | None = None
    event_date: date | None = None
    slides_url: str | None = None
    video_url: str | None = None

    def set_names(self) -> frozenset[str]:
        return frozenset(f.name for f in fields(self) if getattr(self, f.name) is not None)


@dataclass(frozen=True, slots=True)
class SeriesPlacement:
    series_id: uuid.UUID
    position: int


@dataclass(frozen=True, slots=True)
class Author:
    """Who wrote the post, as their token described them when they created it (ADR 0011)."""

    sub: uuid.UUID
    name: str
    login: str
    picture: str | None


@dataclass(frozen=True, slots=True)
class PostContent:
    """Everything an author edits. Lifecycle fields live on `Post`."""

    kind: Kind
    lang: Lang
    slug: str
    title: str
    description: str = ""
    body_mdx: str = ""
    translation_key: str | None = None
    tags: tuple[str, ...] = ()
    topic_ids: tuple[uuid.UUID, ...] = ()
    cover: Cover | None = None
    seo: Seo = field(default_factory=Seo)
    details: KindFields = field(default_factory=KindFields)
    series: SeriesPlacement | None = None


def _clean(text: str | None, *, single_line: bool = False) -> str | None:
    if text is None:
        return None
    text = unicodedata.normalize("NFC", text).replace("\r\n", "\n").replace("\r", "\n")
    text = " ".join(text.split()) if single_line else text.strip()
    return text or None


def normalize(content: PostContent) -> PostContent:
    """Trims and normalises text, removes duplicate tags (case-insensitive) and topics, empties to None."""
    tags: list[str] = []
    for tag in content.tags:
        cleaned = _clean(tag, single_line=True)
        if cleaned and cleaned.casefold() not in {t.casefold() for t in tags}:
            tags.append(cleaned)
    cover = content.cover
    if cover is not None:
        url = _clean(cover.url, single_line=True)
        cover = (
            None
            if url is None
            else Cover(
                url=url,
                alt=_clean(cover.alt, single_line=True) or "",
                credit=_clean(cover.credit, single_line=True),
                caption=_clean(cover.caption, single_line=True),
            )
        )
    seo = content.seo
    details = content.details
    body = unicodedata.normalize("NFC", content.body_mdx).replace("\r\n", "\n").replace("\r", "\n")
    return replace(
        content,
        slug=content.slug.strip(),
        title=_clean(content.title, single_line=True) or "",
        description=_clean(content.description, single_line=True) or "",
        body_mdx=body.strip() + "\n" if body.strip() else "",
        translation_key=_clean(content.translation_key, single_line=True),
        tags=tuple(tags),
        topic_ids=tuple(dict.fromkeys(content.topic_ids)),
        cover=cover,
        seo=Seo(
            title=_clean(seo.title, single_line=True),
            description=_clean(seo.description, single_line=True),
            social_image_url=_clean(seo.social_image_url, single_line=True),
            social_image_alt=_clean(seo.social_image_alt, single_line=True),
            canonical_url=_clean(seo.canonical_url, single_line=True),
            noindex=seo.noindex,
        ),
        details=KindFields(
            external_url=_clean(details.external_url, single_line=True),
            event_name=_clean(details.event_name, single_line=True),
            event_date=details.event_date,
            slides_url=_clean(details.slides_url, single_line=True),
            video_url=_clean(details.video_url, single_line=True),
        ),
    )


@dataclass(frozen=True, slots=True)
class Post:
    id: uuid.UUID
    content: PostContent
    status: Status
    published_at: datetime | None
    revision: int
    reading_minutes: int
    author: Author
    created_at: datetime
    updated_at: datetime

    @staticmethod
    def _checked(content: PostContent, rules: ContentRules) -> PostContent:
        content = normalize(content)
        problems = validate_content(content, rules)
        if problems:
            raise InvalidPostError(problems)
        return content

    @classmethod
    def create(
        cls, *, id: uuid.UUID, content: PostContent, author: Author, now: datetime, rules: ContentRules
    ) -> Post:
        content = cls._checked(content, rules)
        return cls(
            id=id,
            content=content,
            status=Status.DRAFT,
            published_at=None,
            revision=1,
            reading_minutes=reading_minutes(content.body_mdx),
            author=author,
            created_at=now,
            updated_at=now,
        )

    @property
    def is_public(self) -> bool:
        return self.status is Status.PUBLISHED

    def revise(
        self,
        content: PostContent,
        *,
        expected_revision: int,
        now: datetime,
        rules: ContentRules,
        social_image: ImageInfo | None,
    ) -> Post:
        """Replace the content. A published post must stay publishable, because the edit goes live."""
        if expected_revision != self.revision:
            raise RevisionConflictError(expected_revision, self.revision)
        content = self._checked(content, rules)
        if self.is_public:
            _raise_if_blocked(content, social_image)
        return replace(
            self,
            content=content,
            revision=self.revision + 1,
            reading_minutes=reading_minutes(content.body_mdx),
            updated_at=now,
        )

    def publish(self, *, now: datetime, at: datetime | None, social_image: ImageInfo | None) -> Post:
        """Publish now, or backdated to `at` (for posts first published elsewhere). Never in the future:
        scheduled publishing is out of scope. Republishing keeps the first publication date."""
        if self.is_public:
            raise IllegalTransitionError("the post is already published")
        if at is not None and at > now + FUTURE_TOLERANCE:
            raise PostRuleViolationError("published-at-future", "published_at cannot be in the future")
        _raise_if_blocked(self.content, social_image)
        return replace(
            self,
            status=Status.PUBLISHED,
            published_at=at or self.published_at or now,
            revision=self.revision + 1,
            updated_at=now,
        )

    def unpublish(self, *, now: datetime) -> Post:
        if not self.is_public:
            raise IllegalTransitionError("the post is not published")
        return replace(self, status=Status.DRAFT, revision=self.revision + 1, updated_at=now)

    def move_in_series(self, position: int, *, now: datetime) -> Post:
        """Give the post a new position in its series; a post that doesn't move stays as it is."""
        placement = self.content.series
        if placement is None:
            raise IllegalTransitionError("the post is not in a series")
        if placement.position == position:
            return self
        content = replace(self.content, series=replace(placement, position=position))
        return replace(self, content=content, revision=self.revision + 1, updated_at=now)


def order_series(current: Sequence[Post], post_ids: Sequence[uuid.UUID], *, now: datetime) -> list[Post]:
    """Positions 1..n in the order of `post_ids`, which must list each of `current` exactly once (ADR 0017).

    `current` is every post of one series in one language."""
    known = {p.id: p for p in current}
    if len(post_ids) != len(known) or set(post_ids) != set(known):
        raise SeriesOrderMismatchError("list each post of the series in this language exactly once")
    return [known[post_id].move_in_series(i, now=now) for i, post_id in enumerate(post_ids, start=1)]


def _raise_if_blocked(content: PostContent, social_image: ImageInfo | None) -> None:
    errors = [c for c in checklist(content, social_image) if c.level is Level.ERROR]
    if errors:
        raise PublishBlockedError(errors)
