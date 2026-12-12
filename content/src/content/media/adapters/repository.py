"""Media rows in Postgres."""

from collections.abc import Mapping
from typing import Any

from sqlalchemy import insert, select
from sqlalchemy.exc import IntegrityError

from content.media.adapters.tables import media
from content.media.application.ports import DuplicateMediaError
from content.media.domain.media import Media
from content.platform.db import Database
from content.platform.keyset import after_cursor, cursor_after
from content.platform.pagination import Page, PageRequest

_FIELDS = tuple(Media.__dataclass_fields__)


def _from_row(row: Mapping[Any, Any]) -> Media:
    return Media(**{f: row[f] for f in _FIELDS})


class PostgresMediaRepository:
    def __init__(self, db: Database) -> None:
        self._db = db

    async def add(self, item: Media) -> None:
        try:
            async with self._db.connection().begin_nested():
                await self._db.connection().execute(
                    insert(media).values({f: getattr(item, f) for f in _FIELDS})
                )
        except IntegrityError as exc:
            raise DuplicateMediaError from exc

    async def _one(self, column: Any, value: str) -> Media | None:
        row = (await self._db.connection().execute(select(media).where(column == value))).first()
        return _from_row(row._mapping) if row else None

    async def by_sha256(self, sha256: str) -> Media | None:
        return await self._one(media.c.sha256, sha256)

    async def by_url(self, url: str) -> Media | None:
        return await self._one(media.c.url, url)

    async def list(self, page: PageRequest) -> Page[Media]:
        query = select(media)
        condition = after_cursor(media.c.created_at, media.c.id, page.after)
        if condition is not None:
            query = query.where(condition)
        rows = (
            await self._db.connection().execute(
                query.order_by(media.c.created_at.desc(), media.c.id.desc()).limit(page.limit + 1)
            )
        ).all()
        items = [_from_row(r._mapping) for r in rows[: page.limit]]
        more = len(rows) > page.limit
        return Page(
            items=items, next_after=cursor_after(items[-1].created_at, items[-1].id) if more else None
        )
