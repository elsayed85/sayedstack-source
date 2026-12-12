"""PostgreSQL repositories for posts, topics and series (SQLAlchemy Core, explicit row mapping)."""

import uuid
from collections.abc import Iterable, Mapping, Sequence
from typing import Any

from sqlalchemy import Row, Select, Table, delete, exists, func, insert, select, update
from sqlalchemy.exc import IntegrityError

from content.platform.db import Database
from content.platform.keyset import after_cursor, cursor_after
from content.platform.pagination import Page, PageRequest
from content.posts.adapters.tables import post_topics, posts, series, topics
from content.posts.application.errors import ConflictError, InUseError, UnknownReferenceError
from content.posts.application.ports import AdminPostFilter
from content.posts.domain.kinds import Kind, Lang, Status
from content.posts.domain.post import Author, Cover, KindFields, Post, PostContent, Seo, SeriesPlacement
from content.posts.domain.taxonomy import Term, Topic, Translation

_CONFLICTS = {
    "uq_posts_lang_slug": ("slug-taken", "Another post in this language already uses this slug."),
    "uq_posts_lang_translation_key": (
        "translation-key-taken",
        "Another post in this language already uses this translation key.",
    ),
    "uq_posts_series_id_lang_series_position": (
        "series-position-taken",
        "Another post in this language already has this position in the series.",
    ),
    "uq_topics_slug": ("slug-taken", "Another topic already uses this slug."),
    "uq_series_slug": ("slug-taken", "Another series already uses this slug."),
}
# Positions are at most 1000 (domain rule), so parked positions never meet real ones.
_PARKED = 100_000

_REFERENCES = {
    "fk_post_topics_topic_id_topics": ("unknown-topic", "A topic in topic_ids does not exist."),
    "fk_posts_series_id_series": ("unknown-series", "The series does not exist."),
}


def _constraint(exc: IntegrityError) -> str | None:
    cause = getattr(exc.orig, "__cause__", None)
    return getattr(cause, "constraint_name", None) or getattr(exc.orig, "constraint_name", None)


def translate_integrity_error(exc: IntegrityError) -> Exception:
    name = _constraint(exc)
    if name in _CONFLICTS:
        return ConflictError(*_CONFLICTS[name])
    if name in _REFERENCES:
        return UnknownReferenceError(*_REFERENCES[name])
    return exc


def post_values(post: Post) -> dict[str, Any]:
    c = post.content
    cover = c.cover
    return {
        "id": post.id,
        "kind": c.kind.value,
        "lang": c.lang.value,
        "slug": c.slug,
        "translation_key": c.translation_key,
        "title": c.title,
        "description": c.description,
        "body_mdx": c.body_mdx,
        "tags": list(c.tags),
        "cover_url": cover.url if cover else None,
        "cover_alt": cover.alt if cover else None,
        "cover_credit": cover.credit if cover else None,
        "cover_caption": cover.caption if cover else None,
        "seo_title": c.seo.title,
        "seo_description": c.seo.description,
        "social_image_url": c.seo.social_image_url,
        "social_image_alt": c.seo.social_image_alt,
        "canonical_url": c.seo.canonical_url,
        "noindex": c.seo.noindex,
        "external_url": c.details.external_url,
        "event_name": c.details.event_name,
        "event_date": c.details.event_date,
        "slides_url": c.details.slides_url,
        "video_url": c.details.video_url,
        "series_id": c.series.series_id if c.series else None,
        "series_position": c.series.position if c.series else None,
        "reading_minutes": post.reading_minutes,
        "status": post.status.value,
        "published_at": post.published_at,
        "revision": post.revision,
        "author_sub": post.author.sub,
        "author_name": post.author.name,
        "author_login": post.author.login,
        "author_picture": post.author.picture,
        "created_at": post.created_at,
        "updated_at": post.updated_at,
    }


def post_from_row(row: Mapping[Any, Any], topic_ids: Sequence[uuid.UUID]) -> Post:
    cover = (
        Cover(
            url=row["cover_url"],
            alt=row["cover_alt"] or "",
            credit=row["cover_credit"],
            caption=row["cover_caption"],
        )
        if row["cover_url"]
        else None
    )
    content = PostContent(
        kind=Kind(row["kind"]),
        lang=Lang(row["lang"]),
        slug=row["slug"],
        title=row["title"],
        description=row["description"],
        body_mdx=row["body_mdx"],
        translation_key=row["translation_key"],
        tags=tuple(row["tags"]),
        topic_ids=tuple(topic_ids),
        cover=cover,
        seo=Seo(
            title=row["seo_title"],
            description=row["seo_description"],
            social_image_url=row["social_image_url"],
            social_image_alt=row["social_image_alt"],
            canonical_url=row["canonical_url"],
            noindex=row["noindex"],
        ),
        details=KindFields(
            external_url=row["external_url"],
            event_name=row["event_name"],
            event_date=row["event_date"],
            slides_url=row["slides_url"],
            video_url=row["video_url"],
        ),
        series=SeriesPlacement(row["series_id"], row["series_position"]) if row["series_id"] else None,
    )
    return Post(
        id=row["id"],
        content=content,
        status=Status(row["status"]),
        published_at=row["published_at"],
        revision=row["revision"],
        reading_minutes=row["reading_minutes"],
        author=Author(
            sub=row["author_sub"],
            name=row["author_name"],
            login=row["author_login"],
            picture=row["author_picture"],
        ),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


class PostRowLoader:
    """Turns post rows into Posts, loading their topics in one query."""

    def __init__(self, db: Database) -> None:
        self._db = db

    async def topic_ids(self, post_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, list[uuid.UUID]]:
        ids = list(post_ids)
        result: dict[uuid.UUID, list[uuid.UUID]] = {i: [] for i in ids}
        if not ids:
            return result
        rows = await self._db.connection().execute(
            select(post_topics.c.post_id, post_topics.c.topic_id)
            .where(post_topics.c.post_id.in_(ids))
            .order_by(post_topics.c.post_id, post_topics.c.position)
        )
        for post_id, topic_id in rows:
            result[post_id].append(topic_id)
        return result

    async def posts(self, rows: Sequence[Row[Any]]) -> list[Post]:
        topic_map = await self.topic_ids(r._mapping["id"] for r in rows)
        return [post_from_row(r._mapping, topic_map[r._mapping["id"]]) for r in rows]


async def keyset_page(
    db: Database, loader: PostRowLoader, query: Select[Any], time_col: Any, page: PageRequest, time_key: str
) -> Page[Post]:
    condition = after_cursor(time_col, posts.c.id, page.after)
    if condition is not None:
        query = query.where(condition)
    rows = (
        await db.connection().execute(
            query.order_by(time_col.desc(), posts.c.id.desc()).limit(page.limit + 1)
        )
    ).all()
    items = await loader.posts(rows[: page.limit])
    next_after = None
    if len(rows) > page.limit:
        last = items[-1]
        t = getattr(last, time_key)
        next_after = cursor_after(t, last.id)
    return Page(items=items, next_after=next_after)


class PostgresPostRepository:
    def __init__(self, db: Database) -> None:
        self._db = db
        self._loader = PostRowLoader(db)

    async def get(self, post_id: uuid.UUID, *, for_update: bool = False) -> Post | None:
        query = select(posts).where(posts.c.id == post_id)
        if for_update:
            query = query.with_for_update()
        row = (await self._db.connection().execute(query)).first()
        return (await self._loader.posts([row]))[0] if row else None

    async def _write_topics(self, post: Post) -> None:
        conn = self._db.connection()
        await conn.execute(delete(post_topics).where(post_topics.c.post_id == post.id))
        if post.content.topic_ids:
            await conn.execute(
                insert(post_topics),
                [
                    {"post_id": post.id, "topic_id": t, "position": i}
                    for i, t in enumerate(post.content.topic_ids)
                ],
            )

    async def add(self, post: Post) -> None:
        try:
            async with self._db.connection().begin_nested():
                await self._db.connection().execute(insert(posts).values(post_values(post)))
                await self._write_topics(post)
        except IntegrityError as exc:
            raise translate_integrity_error(exc) from exc

    async def update(self, post: Post) -> None:
        values = post_values(post)
        del values["id"], values["created_at"], values["author_sub"]
        try:
            async with self._db.connection().begin_nested():
                await self._db.connection().execute(update(posts).where(posts.c.id == post.id).values(values))
                await self._write_topics(post)
        except IntegrityError as exc:
            raise translate_integrity_error(exc) from exc

    async def delete(self, post_id: uuid.UUID) -> None:
        await self._db.connection().execute(delete(posts).where(posts.c.id == post_id))

    async def list(self, filters: AdminPostFilter, page: PageRequest) -> Page[Post]:
        query = select(posts)
        if filters.status:
            query = query.where(posts.c.status == filters.status.value)
        if filters.kind:
            query = query.where(posts.c.kind == filters.kind.value)
        if filters.lang:
            query = query.where(posts.c.lang == filters.lang.value)
        if filters.topic_id:
            query = query.where(
                exists().where(
                    post_topics.c.post_id == posts.c.id, post_topics.c.topic_id == filters.topic_id
                )
            )
        if filters.series_id:
            query = query.where(posts.c.series_id == filters.series_id)
        return await keyset_page(self._db, self._loader, query, posts.c.updated_at, page, "updated_at")

    async def in_series(
        self, series_id: uuid.UUID, lang: Lang, *, for_update: bool = False
    ) -> Sequence[Post]:
        query = (
            select(posts)
            .where(posts.c.series_id == series_id, posts.c.lang == lang.value)
            .order_by(posts.c.series_position)
        )
        if for_update:
            query = query.with_for_update()
        rows = (await self._db.connection().execute(query)).all()
        return await self._loader.posts(rows)

    async def series_exists(self, series_id: uuid.UUID) -> bool:
        query = select(exists().where(series.c.id == series_id))
        return bool((await self._db.connection().execute(query)).scalar())

    async def save_series_positions(self, posts_: Sequence[Post]) -> None:
        # The unique (series, lang, position) constraint is checked row by row, so a swap would collide.
        # Park every post outside the range first, then write the final positions.
        conn = self._db.connection()
        ids = [p.id for p in posts_]
        if not ids:
            return
        await conn.execute(
            update(posts).where(posts.c.id.in_(ids)).values(series_position=posts.c.series_position + _PARKED)
        )
        for post in posts_:
            placement = post.content.series
            assert placement is not None
            await conn.execute(
                update(posts)
                .where(posts.c.id == post.id)
                .values(
                    series_position=placement.position, revision=post.revision, updated_at=post.updated_at
                )
            )


def term_from_row[T: Term](kind: type[T], row: Mapping[Any, Any]) -> T:
    return kind(
        id=row["id"],
        slug=row["slug"],
        translations={
            Lang(lang): Translation(name=v.get("name", ""), description=v.get("description", ""))
            for lang, v in row["translations"].items()
        },
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


def term_values(term: Term) -> dict[str, Any]:
    return {
        "id": term.id,
        "slug": term.slug,
        "translations": {
            lang.value: {"name": t.name, "description": t.description}
            for lang, t in term.translations.items()
        },
        "created_at": term.created_at,
        "updated_at": term.updated_at,
    }


class PostgresTermRepository[T: Term]:
    def __init__(self, db: Database, kind: type[T]) -> None:
        self._db = db
        self._kind = kind
        self._table: Table = topics if kind is Topic else series

    async def get(self, term_id: uuid.UUID, *, for_update: bool = False) -> T | None:
        query = select(self._table).where(self._table.c.id == term_id)
        if for_update:
            query = query.with_for_update()
        row = (await self._db.connection().execute(query)).first()
        return term_from_row(self._kind, row._mapping) if row else None

    async def list(self) -> list[T]:
        rows = await self._db.connection().execute(select(self._table).order_by(self._table.c.slug))
        return [term_from_row(self._kind, r._mapping) for r in rows]

    async def add(self, term: T) -> None:
        try:
            async with self._db.connection().begin_nested():
                await self._db.connection().execute(insert(self._table).values(term_values(term)))
        except IntegrityError as exc:
            raise translate_integrity_error(exc) from exc

    async def update(self, term: T) -> None:
        values = term_values(term)
        del values["id"], values["created_at"]
        try:
            async with self._db.connection().begin_nested():
                await self._db.connection().execute(
                    update(self._table).where(self._table.c.id == term.id).values(values)
                )
        except IntegrityError as exc:
            raise translate_integrity_error(exc) from exc

    async def delete(self, term_id: uuid.UUID) -> None:
        conn = self._db.connection()
        # Lock the term first: a post linking it concurrently either committed already (and is counted
        # below) or waits on this lock and then fails its foreign key check.
        await conn.execute(select(self._table.c.id).where(self._table.c.id == term_id).with_for_update())
        in_use = (
            select(func.count()).select_from(post_topics).where(post_topics.c.topic_id == term_id)
            if self._kind is Topic
            else select(func.count()).select_from(posts).where(posts.c.series_id == term_id)
        )
        if (await conn.execute(in_use)).scalar_one():
            raise InUseError
        try:
            async with conn.begin_nested():
                await conn.execute(delete(self._table).where(self._table.c.id == term_id))
        except IntegrityError as exc:  # a reference the count could not see: still "in use", not a 500
            raise InUseError from exc
