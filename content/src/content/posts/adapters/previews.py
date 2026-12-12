"""PostgreSQL storage for draft previews (ADR 0018)."""

import dataclasses
import json
import uuid
from collections.abc import Mapping
from datetime import datetime
from typing import Any

from sqlalchemy import delete, insert, select, update

from content.platform.db import Database
from content.posts.adapters.schemas import PostIn
from content.posts.adapters.tables import post_previews
from content.posts.application.previews import Preview
from content.posts.domain.post import Author, PostContent


def _json(value: object) -> Any:
    """Dataclasses as plain JSON: enums by value, ids and dates as strings."""
    return json.loads(json.dumps(dataclasses.asdict(value), default=str))  # type: ignore[call-overload]


def _content(data: Mapping[str, Any]) -> PostContent:
    # Stored content has the same fields as the admin API's post body, so the API model reads it back.
    return PostIn.model_validate(data).to_content()


def _author(data: Mapping[str, Any]) -> Author:
    return Author(sub=uuid.UUID(data["sub"]), name=data["name"], login=data["login"], picture=data["picture"])


def _values(p: Preview) -> dict[str, Any]:
    return {
        "post_id": p.post_id,
        "content": _json(p.content),
        "author": _json(p.author),
        "updated_at": p.updated_at,
        "expires_at": p.expires_at,
    }


class PostgresPreviewRepository:
    def __init__(self, db: Database) -> None:
        self._db = db

    async def add(self, preview: Preview) -> None:
        await self._db.connection().execute(insert(post_previews).values(id=preview.id, **_values(preview)))

    async def get(self, preview_id: str) -> Preview | None:
        query = select(post_previews).where(post_previews.c.id == preview_id)
        row = (await self._db.connection().execute(query)).first()
        if row is None:
            return None
        m = row._mapping
        return Preview(
            id=m["id"],
            post_id=m["post_id"],
            content=_content(m["content"]),
            author=_author(m["author"]),
            updated_at=m["updated_at"],
            expires_at=m["expires_at"],
        )

    async def update(self, preview: Preview) -> None:
        await self._db.connection().execute(
            update(post_previews).where(post_previews.c.id == preview.id).values(**_values(preview))
        )

    async def delete_expired(self, now: datetime) -> None:
        await self._db.connection().execute(delete(post_previews).where(post_previews.c.expires_at <= now))
