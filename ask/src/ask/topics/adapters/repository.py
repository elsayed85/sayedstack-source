"""Topics in PostgreSQL."""

import uuid
from typing import Any

from sqlalchemy import delete, select, update
from sqlalchemy.engine import Row
from sqlalchemy.exc import IntegrityError

from ask.platform.db import Database
from ask.topics.adapters.tables import topics
from ask.topics.application.ports import TopicInUseError, TopicSlugTakenError
from ask.topics.domain.topic import Topic, Translation


def _topic(r: Row[Any]) -> Topic:
    translations = {
        lang: Translation(t["name"], t.get("description")) for lang, t in dict(r.translations).items()
    }
    return Topic(r.id, r.slug, translations, r.created_at, r.updated_at)


def _json(t: Topic) -> dict[str, Any]:
    return {lang: {"name": x.name, "description": x.description} for lang, x in t.translations.items()}


class PostgresTopicRepository:
    def __init__(self, db: Database) -> None:
        self._db = db

    async def all(self) -> list[Topic]:
        rows = await self._db.connection().execute(select(topics).order_by(topics.c.slug))
        return [_topic(r) for r in rows]

    async def get(self, topic_id: uuid.UUID) -> Topic | None:
        row = (await self._db.connection().execute(select(topics).where(topics.c.id == topic_id))).first()
        return _topic(row) if row else None

    async def get_many(self, ids: list[uuid.UUID]) -> list[Topic]:
        if not ids:
            return []
        rows = await self._db.connection().execute(select(topics).where(topics.c.id.in_(ids)))
        return [_topic(r) for r in rows]

    async def by_slug(self, slug: str) -> Topic | None:
        row = (await self._db.connection().execute(select(topics).where(topics.c.slug == slug))).first()
        return _topic(row) if row else None

    async def add(self, topic: Topic) -> None:
        values = {
            "id": topic.id,
            "slug": topic.slug,
            "translations": _json(topic),
            "created_at": topic.created_at,
            "updated_at": topic.updated_at,
        }
        await self._write(topics.insert().values(**values))

    async def save(self, topic: Topic) -> None:
        stmt = (
            update(topics)
            .where(topics.c.id == topic.id)
            .values(slug=topic.slug, translations=_json(topic), updated_at=topic.updated_at)
        )
        await self._write(stmt)

    async def _write(self, stmt: Any) -> None:
        try:
            await self._db.connection().execute(stmt)
        except IntegrityError as exc:
            if "uq_topics_slug" in str(exc.orig):
                raise TopicSlugTakenError from exc
            raise

    async def delete(self, topic_id: uuid.UUID) -> bool:
        try:
            result = await self._db.connection().execute(
                delete(topics).where(topics.c.id == topic_id).returning(topics.c.id)
            )
        except IntegrityError as exc:
            raise TopicInUseError from exc
        return result.first() is not None
