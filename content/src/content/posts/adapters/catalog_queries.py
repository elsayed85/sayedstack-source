"""SQL for the public read side (published posts only)."""

import uuid
from typing import Any

from sqlalchemy import Text, cast, exists, func, literal, select
from sqlalchemy.dialects.postgresql import ARRAY

from content.platform.db import Database
from content.platform.pagination import Page, PageRequest
from content.posts.adapters.repositories import PostRowLoader, keyset_page, term_from_row
from content.posts.adapters.tables import post_topics, posts, series, topics
from content.posts.application.catalog import ListedPost, PublicFilter, TermCount, TermRef, TranslationRef
from content.posts.domain.kinds import Lang, Status
from content.posts.domain.post import Post
from content.posts.domain.taxonomy import Series, Topic

PUBLISHED = posts.c.status == Status.PUBLISHED.value


class PostgresCatalogQueries:
    def __init__(self, db: Database) -> None:
        self._db = db
        self._loader = PostRowLoader(db)

    async def _with_topics(self, items: list[Post]) -> list[ListedPost]:
        """Attach each post's topics, named in the post's own language."""
        ids = {t for p in items for t in p.content.topic_ids}
        by_id: dict[uuid.UUID, Topic] = {}
        if ids:
            rows = await self._db.connection().execute(select(topics).where(topics.c.id.in_(ids)))
            by_id = {r._mapping["id"]: term_from_row(Topic, r._mapping) for r in rows}
        return [
            ListedPost(
                post=p,
                topics=[
                    TermRef(slug=by_id[t].slug, name=by_id[t].text(p.content.lang).name)
                    for t in p.content.topic_ids
                    if t in by_id
                ],
            )
            for p in items
        ]

    async def listed(self, post: Post) -> ListedPost:
        return (await self._with_topics([post]))[0]

    async def list_posts(self, filters: PublicFilter, page: PageRequest) -> Page[ListedPost]:
        query = select(posts).where(PUBLISHED)
        if filters.lang:
            query = query.where(posts.c.lang == filters.lang.value)
        if filters.kind:
            query = query.where(posts.c.kind == filters.kind.value)
        if filters.tag:
            query = query.where(posts.c.tags.contains(cast([filters.tag], ARRAY(Text))))
        if filters.topic:
            query = query.where(
                exists()
                .where(post_topics.c.post_id == posts.c.id)
                .where(post_topics.c.topic_id == topics.c.id)
                .where(topics.c.slug == filters.topic)
            )
        if filters.series:
            query = query.where(
                posts.c.series_id
                == select(series.c.id).where(series.c.slug == filters.series).scalar_subquery()
            )
        result = await keyset_page(self._db, self._loader, query, posts.c.published_at, page, "published_at")
        return Page(items=await self._with_topics(list(result.items)), next_after=result.next_after)

    async def get_post(self, lang: Lang, slug: str) -> ListedPost | None:
        row = (
            await self._db.connection().execute(
                select(posts).where(PUBLISHED, posts.c.lang == lang.value, posts.c.slug == slug)
            )
        ).first()
        if row is None:
            return None
        return (await self._with_topics(await self._loader.posts([row])))[0]

    async def get_post_by_id(self, post_id: uuid.UUID) -> ListedPost | None:
        row = (
            await self._db.connection().execute(select(posts).where(PUBLISHED, posts.c.id == post_id))
        ).first()
        if row is None:
            return None
        return (await self._with_topics(await self._loader.posts([row])))[0]

    async def get_series(self, series_id: uuid.UUID) -> Series | None:
        row = (await self._db.connection().execute(select(series).where(series.c.id == series_id))).first()
        return term_from_row(Series, row._mapping) if row else None

    async def series_by_slug(self, slug: str) -> Series | None:
        row = (await self._db.connection().execute(select(series).where(series.c.slug == slug))).first()
        return term_from_row(Series, row._mapping) if row else None

    async def series_parts(self, series_id: uuid.UUID, lang: Lang) -> list[ListedPost]:
        rows = (
            await self._db.connection().execute(
                select(posts)
                .where(PUBLISHED, posts.c.series_id == series_id, posts.c.lang == lang.value)
                .order_by(posts.c.series_position)
            )
        ).all()
        return await self._with_topics(await self._loader.posts(rows))

    async def related(self, post: Post, limit: int) -> list[ListedPost]:
        """Same language; score = 2 × shared topics + shared tags; best score, then newest."""
        topic_ids = list(post.content.topic_ids)
        shared_topics: Any = (
            select(func.count())
            .select_from(post_topics)
            .where(post_topics.c.post_id == posts.c.id, post_topics.c.topic_id.in_(topic_ids))
            .scalar_subquery()
            if topic_ids
            else literal(0)
        )
        # A correlated count over unnest(): members of a compound select (INTERSECT) are not correlated by
        # SQLAlchemy, which silently scored every candidate against every post's tags.
        tag = func.unnest(posts.c.tags).table_valued("tag").render_derived(name="t")
        shared_tags: Any = (
            select(func.count())
            .select_from(tag)
            .where(tag.c.tag.in_(list(post.content.tags)))
            .scalar_subquery()
            if post.content.tags
            else literal(0)
        )
        score = (2 * shared_topics + shared_tags).label("score")
        scored = (
            select(posts, score)
            .where(PUBLISHED, posts.c.lang == post.content.lang.value, posts.c.id != post.id)
            .subquery()
        )
        rows = (
            await self._db.connection().execute(
                select(scored)
                .where(scored.c.score > 0)
                .order_by(scored.c.score.desc(), scored.c.published_at.desc(), scored.c.id.desc())
                .limit(limit)
            )
        ).all()
        return await self._with_topics(await self._loader.posts(rows))

    async def translations(self, post: Post) -> list[TranslationRef]:
        key = post.content.translation_key
        if key is None:
            return []
        rows = await self._db.connection().execute(
            select(posts.c.id, posts.c.lang, posts.c.slug).where(
                PUBLISHED, posts.c.translation_key == key, posts.c.id != post.id
            )
        )
        refs = [TranslationRef(id=r.id, lang=Lang(r.lang), slug=r.slug) for r in rows]
        order = list(Lang)
        return sorted(refs, key=lambda r: order.index(r.lang))

    async def _counts(self, lang: Lang | None, kind: type[Topic] | type[Series]) -> list[tuple[Any, int]]:
        visible = [PUBLISHED] + ([posts.c.lang == lang.value] if lang else [])
        if kind is Topic:
            count = (
                select(func.count())
                .select_from(post_topics.join(posts, posts.c.id == post_topics.c.post_id))
                .where(post_topics.c.topic_id == topics.c.id, *visible)
                .scalar_subquery()
            )
            rows = await self._db.connection().execute(
                select(topics, count.label("n")).order_by(topics.c.slug)
            )
        else:
            parts = select(func.count()).select_from(posts).where(posts.c.series_id == series.c.id, *visible)
            rows = await self._db.connection().execute(
                select(series, parts.scalar_subquery().label("n")).order_by(series.c.slug)
            )
        return [(r._mapping, r._mapping["n"]) for r in rows]

    async def topics(self, lang: Lang | None) -> list[TermCount[Topic]]:
        return [TermCount(term_from_row(Topic, m), n) for m, n in await self._counts(lang, Topic)]

    async def series_list(self, lang: Lang | None) -> list[TermCount[Series]]:
        return [TermCount(term_from_row(Series, m), n) for m, n in await self._counts(lang, Series)]
