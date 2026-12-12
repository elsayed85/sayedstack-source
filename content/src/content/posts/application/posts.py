"""Use cases for managing posts (dashboard). The sites read the public API on each request (ADR 0013), so a
committed change is public at once."""

import uuid
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime

from content.platform.clock import Clock
from content.platform.pagination import Page, PageRequest
from content.posts.application.errors import NotAllowedError, NotFoundError
from content.posts.application.ports import (
    AdminPostFilter,
    ImageInfoLookup,
    PostRepository,
    Transactions,
)
from content.posts.domain.kinds import Lang
from content.posts.domain.post import Author, Post, PostContent, order_series
from content.posts.domain.rules import ContentRules
from content.posts.domain.seo import Check, ImageInfo, checklist

ADMIN_SCOPE = "content:admin"


@dataclass(frozen=True, slots=True)
class Editor:
    """The caller, as the authorization policy sees them."""

    author: Author
    scopes: frozenset[str]


class PostPolicy:
    """Who may change which post (ADR 0011). v1: only `content:admin`, for every post.

    Inviting authors later adds a scope (for example `content:write`) and a rule here, such as
    "authors may edit their own drafts"; the use cases already ask this policy before every change.
    """

    def ensure_can_create(self, editor: Editor) -> None:
        if ADMIN_SCOPE not in editor.scopes:
            raise NotAllowedError

    def ensure_can_change(self, editor: Editor, post: Post) -> None:
        if ADMIN_SCOPE not in editor.scopes:
            raise NotAllowedError


@dataclass(frozen=True, slots=True)
class CheckedPost:
    post: Post
    checks: list[Check]


class PostService:
    def __init__(
        self,
        *,
        tx: Transactions,
        posts: PostRepository,
        images: ImageInfoLookup,
        clock: Clock,
        rules: ContentRules,
        policy: PostPolicy | None = None,
        new_id: Callable[[], uuid.UUID] = uuid.uuid7,
    ) -> None:
        self._tx = tx
        self._posts = posts
        self._images = images
        self._clock = clock
        self._rules = rules
        self._policy = policy or PostPolicy()
        self._new_id = new_id

    async def _image(self, content: PostContent) -> ImageInfo | None:
        url = content.seo.social_image_url
        return await self._images.find(url) if url else None

    async def _checked(self, post: Post) -> CheckedPost:
        return CheckedPost(post, checklist(post.content, await self._image(post.content)))

    async def _load(self, post_id: uuid.UUID, *, for_update: bool = False) -> Post:
        post = await self._posts.get(post_id, for_update=for_update)
        if post is None:
            raise NotFoundError("post")
        return post

    async def create(self, editor: Editor, content: PostContent) -> CheckedPost:
        self._policy.ensure_can_create(editor)
        async with self._tx.transaction():
            post = Post.create(
                id=self._new_id(),
                content=content,
                author=editor.author,
                now=self._clock.now(),
                rules=self._rules,
            )
            await self._posts.add(post)
            return await self._checked(post)

    async def get(self, post_id: uuid.UUID) -> CheckedPost:
        async with self._tx.transaction():
            return await self._checked(await self._load(post_id))

    async def list(self, filters: AdminPostFilter, page: PageRequest) -> Page[Post]:
        async with self._tx.transaction():
            return await self._posts.list(filters, page)

    async def replace(
        self, editor: Editor, post_id: uuid.UUID, content: PostContent, expected_revision: int
    ) -> CheckedPost:
        async with self._tx.transaction():
            post = await self._load(post_id, for_update=True)
            self._policy.ensure_can_change(editor, post)
            revised = post.revise(
                content,
                expected_revision=expected_revision,
                now=self._clock.now(),
                rules=self._rules,
                social_image=await self._image(content),
            )
            await self._posts.update(revised)
            return await self._checked(revised)

    async def order_series(
        self, editor: Editor, series_id: uuid.UUID, lang: Lang, post_ids: Sequence[uuid.UUID]
    ) -> Sequence[Post]:
        """Positions 1..n for a series' posts in one language, in one transaction (ADR 0017)."""
        async with self._tx.transaction():
            if not await self._posts.series_exists(series_id):
                raise NotFoundError("series")
            current = await self._posts.in_series(series_id, lang, for_update=True)
            for post in current:
                self._policy.ensure_can_change(editor, post)
            ordered = order_series(current, post_ids, now=self._clock.now())
            await self._posts.save_series_positions(ordered)
            return ordered

    async def delete(self, editor: Editor, post_id: uuid.UUID) -> None:
        async with self._tx.transaction():
            post = await self._load(post_id, for_update=True)
            self._policy.ensure_can_change(editor, post)
            await self._posts.delete(post_id)

    async def publish(self, editor: Editor, post_id: uuid.UUID, at: datetime | None) -> CheckedPost:
        async with self._tx.transaction():
            post = await self._load(post_id, for_update=True)
            self._policy.ensure_can_change(editor, post)
            published = post.publish(
                now=self._clock.now(), at=at, social_image=await self._image(post.content)
            )
            await self._posts.update(published)
            return await self._checked(published)

    async def unpublish(self, editor: Editor, post_id: uuid.UUID) -> CheckedPost:
        async with self._tx.transaction():
            post = await self._load(post_id, for_update=True)
            self._policy.ensure_can_change(editor, post)
            draft = post.unpublish(now=self._clock.now())
            await self._posts.update(draft)
            return await self._checked(draft)
