"""The public read side: published posts with their topics, series navigation and related posts.

Reads skip the write model's rules and go straight to read models built by a query adapter.
"""

import uuid
from dataclasses import dataclass
from typing import Protocol

from content.platform.pagination import Page, PageRequest
from content.posts.application.errors import NotFoundError
from content.posts.application.ports import Transactions
from content.posts.domain.kinds import Kind, Lang
from content.posts.domain.post import Post
from content.posts.domain.taxonomy import Series, Term, Topic

RELATED_LIMIT = 3


@dataclass(frozen=True, slots=True)
class TermRef:
    slug: str
    name: str


@dataclass(frozen=True, slots=True)
class ListedPost:
    post: Post
    topics: list[TermRef]


@dataclass(frozen=True, slots=True)
class PostRef:
    lang: Lang
    slug: str
    title: str


@dataclass(frozen=True, slots=True)
class TranslationRef:
    id: uuid.UUID
    lang: Lang
    slug: str


@dataclass(frozen=True, slots=True)
class SeriesNavigation:
    slug: str
    name: str
    position: int
    total: int
    previous: PostRef | None
    next: PostRef | None


@dataclass(frozen=True, slots=True)
class PublishedPost:
    listed: ListedPost
    series: SeriesNavigation | None
    related: list[ListedPost]
    translations: list[TranslationRef]


@dataclass(frozen=True, slots=True)
class PublishedRef:
    """A published post found by id, with its translations (ADR 0019)."""

    listed: ListedPost
    translations: list[TranslationRef]


@dataclass(frozen=True, slots=True)
class PublicFilter:
    lang: Lang | None = None
    kind: Kind | None = None
    topic: str | None = None
    tag: str | None = None
    series: str | None = None


@dataclass(frozen=True, slots=True)
class TermCount[T: Term]:
    term: T
    post_count: int


@dataclass(frozen=True, slots=True)
class SeriesDetail:
    series: Series
    parts: list[ListedPost]


class CatalogQueries(Protocol):
    async def list_posts(self, filters: PublicFilter, page: PageRequest) -> Page[ListedPost]: ...

    async def get_post(self, lang: Lang, slug: str) -> ListedPost | None: ...

    async def get_post_by_id(self, post_id: uuid.UUID) -> ListedPost | None:
        """A published post by id; None for drafts and unknown ids."""
        ...

    async def listed(self, post: Post) -> ListedPost:
        """The post with its topics, named in its language. For posts that aren't stored (previews)."""
        ...

    async def series_parts(self, series_id: uuid.UUID, lang: Lang) -> list[ListedPost]: ...

    async def get_series(self, series_id: uuid.UUID) -> Series | None: ...

    async def related(self, post: Post, limit: int) -> list[ListedPost]: ...

    async def translations(self, post: Post) -> list[TranslationRef]:
        """The other published posts sharing the post's translation key, in Lang order."""
        ...

    async def topics(self, lang: Lang | None) -> list[TermCount[Topic]]: ...

    async def series_list(self, lang: Lang | None) -> list[TermCount[Series]]: ...

    async def series_by_slug(self, slug: str) -> Series | None: ...


class Catalog:
    def __init__(self, *, tx: Transactions, queries: CatalogQueries) -> None:
        self._tx = tx
        self._q = queries

    async def list_posts(self, filters: PublicFilter, page: PageRequest) -> Page[ListedPost]:
        async with self._tx.transaction():
            return await self._q.list_posts(filters, page)

    async def get_post(self, lang: Lang, slug: str) -> PublishedPost:
        async with self._tx.transaction():
            listed = await self._q.get_post(lang, slug)
            if listed is None:
                raise NotFoundError("post")
            placement = listed.post.content.series
            navigation = None
            if placement is not None:
                series = await self._q.get_series(placement.series_id)
                parts = await self._q.series_parts(placement.series_id, lang)
                if series is not None:
                    navigation = _navigation(series, lang, listed.post.id, [p.post for p in parts])
            related = await self._q.related(listed.post, RELATED_LIMIT)
            translations = await self._q.translations(listed.post)
            return PublishedPost(listed=listed, series=navigation, related=related, translations=translations)

    async def published_by_id(self, post_id: uuid.UUID) -> PublishedRef:
        async with self._tx.transaction():
            listed = await self._q.get_post_by_id(post_id)
            if listed is None:
                raise NotFoundError("post")
            return PublishedRef(listed=listed, translations=await self._q.translations(listed.post))

    async def preview(self, post: Post) -> PublishedPost:
        """An unpublished version of a post as readers would get it (ADR 0018). Its series navigation places
        it among the published parts at its position; related posts and translations stay empty."""
        async with self._tx.transaction():
            listed = await self._q.listed(post)
            placement = post.content.series
            navigation = None
            if placement is not None:
                series = await self._q.get_series(placement.series_id)
                if series is not None:
                    lang = post.content.lang
                    others = [
                        p.post
                        for p in await self._q.series_parts(placement.series_id, lang)
                        if p.post.id != post.id
                    ]
                    at = placement.position
                    before = sum(1 for p in others if p.content.series and p.content.series.position < at)
                    parts = [*others[:before], post, *others[before:]]
                    navigation = _navigation(series, lang, post.id, parts)
            return PublishedPost(listed=listed, series=navigation, related=[], translations=[])

    async def topics(self, lang: Lang | None) -> list[TermCount[Topic]]:
        async with self._tx.transaction():
            return await self._q.topics(lang)

    async def series_list(self, lang: Lang | None) -> list[TermCount[Series]]:
        async with self._tx.transaction():
            return await self._q.series_list(lang)

    async def series_detail(self, lang: Lang, slug: str) -> SeriesDetail:
        async with self._tx.transaction():
            series = await self._q.series_by_slug(slug)
            if series is None:
                raise NotFoundError("series")
            return SeriesDetail(series=series, parts=await self._q.series_parts(series.id, lang))


def _navigation(series: Series, lang: Lang, post_id: uuid.UUID, parts: list[Post]) -> SeriesNavigation | None:
    """Previous/next among the *published* parts in this language, in position order."""
    ids = [p.id for p in parts]
    if post_id not in ids:
        return None
    index = ids.index(post_id)

    def ref(i: int) -> PostRef | None:
        if not 0 <= i < len(parts):
            return None
        c = parts[i].content
        return PostRef(lang=c.lang, slug=c.slug, title=c.title)

    return SeriesNavigation(
        slug=series.slug,
        name=series.text(lang).name,
        position=index + 1,
        total=len(parts),
        previous=ref(index - 1),
        next=ref(index + 1),
    )
