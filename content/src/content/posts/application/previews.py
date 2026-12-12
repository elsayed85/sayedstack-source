"""Draft previews (ADR 0018): the dashboard stores what is being written, the site reads it like a post.

A preview's id is the permission to read it, so it is long and random. Previews are never listed, and they
expire two hours after their last write. Publishing rules don't apply: a preview is half-written by nature.
"""

import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from typing import Protocol

from content.platform.clock import Clock
from content.posts.application.catalog import Catalog, PublishedPost
from content.posts.application.errors import NotFoundError
from content.posts.application.ports import PostRepository, Transactions
from content.posts.application.posts import Editor, PostPolicy
from content.posts.domain.kinds import Status
from content.posts.domain.mdx import reading_minutes
from content.posts.domain.post import Author, Post, PostContent

PREVIEW_TTL = timedelta(hours=2)


@dataclass(frozen=True, slots=True)
class Preview:
    id: str
    post_id: uuid.UUID
    """The saved post this previews, or a fresh id for a post that doesn't exist yet."""
    content: PostContent
    author: Author
    updated_at: datetime
    expires_at: datetime


class PreviewRepository(Protocol):
    async def add(self, preview: Preview) -> None: ...

    async def get(self, preview_id: str) -> Preview | None: ...

    async def update(self, preview: Preview) -> None: ...

    async def delete_expired(self, now: datetime) -> None: ...


def new_preview_id() -> str:
    return secrets.token_urlsafe(32)


class PreviewService:
    def __init__(
        self,
        *,
        tx: Transactions,
        previews: PreviewRepository,
        posts: PostRepository,
        catalog: Catalog,
        clock: Clock,
        policy: PostPolicy | None = None,
        new_id: Callable[[], str] = new_preview_id,
        new_post_id: Callable[[], uuid.UUID] = uuid.uuid7,
    ) -> None:
        self._tx = tx
        self._previews = previews
        self._posts = posts
        self._catalog = catalog
        self._clock = clock
        self._policy = policy or PostPolicy()
        self._new_id = new_id
        self._new_post_id = new_post_id

    async def create(self, editor: Editor, post_id: uuid.UUID | None, content: PostContent) -> Preview:
        self._policy.ensure_can_create(editor)
        now = self._clock.now()
        preview = Preview(
            id=self._new_id(),
            post_id=post_id or self._new_post_id(),
            content=content,
            author=editor.author,
            updated_at=now,
            expires_at=now + PREVIEW_TTL,
        )
        async with self._tx.transaction():
            await self._previews.delete_expired(now)
            await self._previews.add(preview)
        return preview

    async def replace(
        self, editor: Editor, preview_id: str, post_id: uuid.UUID | None, content: PostContent
    ) -> Preview:
        self._policy.ensure_can_create(editor)
        now = self._clock.now()
        async with self._tx.transaction():
            current = await self._live(preview_id, now)
            preview = replace(
                current,
                post_id=post_id or current.post_id,
                content=content,
                updated_at=now,
                expires_at=now + PREVIEW_TTL,
            )
            await self._previews.update(preview)
            return preview

    async def read(self, preview_id: str) -> PublishedPost:
        """The preview as the public API shows a published post, always marked noindex."""
        async with self._tx.transaction():
            preview = await self._live(preview_id, self._clock.now())
            saved = await self._posts.get(preview.post_id)
            published_at = preview.updated_at
            author = preview.author
            if saved is not None and saved.published_at is not None:
                published_at = saved.published_at
                author = saved.author
            content = replace(preview.content, seo=replace(preview.content.seo, noindex=True))
            post = Post(
                id=preview.post_id,
                content=content,
                status=Status.PUBLISHED,
                published_at=published_at,
                revision=saved.revision if saved else 0,
                reading_minutes=reading_minutes(content.body_mdx),
                author=author,
                created_at=saved.created_at if saved else preview.updated_at,
                updated_at=preview.updated_at,
            )
            return await self._catalog.preview(post)

    async def _live(self, preview_id: str, now: datetime) -> Preview:
        preview = await self._previews.get(preview_id)
        if preview is None or preview.expires_at <= now:
            raise NotFoundError("preview")
        return preview
