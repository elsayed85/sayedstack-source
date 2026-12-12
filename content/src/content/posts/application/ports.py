"""What the posts use cases need from the outside world. Adapters implement these; bootstrap wires them."""

import uuid
from collections.abc import Sequence
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass
from typing import Protocol

from content.platform.pagination import Page, PageRequest
from content.posts.domain.kinds import Kind, Lang, Status
from content.posts.domain.post import Post
from content.posts.domain.seo import ImageInfo
from content.posts.domain.taxonomy import Term


class Transactions(Protocol):
    def transaction(self) -> AbstractAsyncContextManager[None]: ...


@dataclass(frozen=True, slots=True)
class AdminPostFilter:
    status: Status | None = None
    kind: Kind | None = None
    lang: Lang | None = None
    topic_id: uuid.UUID | None = None
    series_id: uuid.UUID | None = None


class PostRepository(Protocol):
    async def get(self, post_id: uuid.UUID, *, for_update: bool = False) -> Post | None: ...

    async def add(self, post: Post) -> None:
        """Raises ConflictError or UnknownReferenceError."""
        ...

    async def update(self, post: Post) -> None:
        """Raises ConflictError or UnknownReferenceError."""
        ...

    async def delete(self, post_id: uuid.UUID) -> None: ...

    async def list(self, filters: AdminPostFilter, page: PageRequest) -> Page[Post]: ...

    async def in_series(
        self, series_id: uuid.UUID, lang: Lang, *, for_update: bool = False
    ) -> Sequence[Post]:
        """Every post of one series in one language, in position order."""
        ...

    async def series_exists(self, series_id: uuid.UUID) -> bool: ...

    async def save_series_positions(self, posts: Sequence[Post]) -> None:
        """Writes the posts' positions, revisions and times in one go, so swapped positions never collide."""
        ...


class TermRepository[T: Term](Protocol):
    async def get(self, term_id: uuid.UUID, *, for_update: bool = False) -> T | None: ...

    async def list(self) -> list[T]: ...

    async def add(self, term: T) -> None:
        """Raises ConflictError when the slug is taken."""
        ...

    async def update(self, term: T) -> None: ...

    async def delete(self, term_id: uuid.UUID) -> None:
        """Raises InUseError when posts still reference the term."""
        ...


class ImageInfoLookup(Protocol):
    """What Content knows about an uploaded image, by its public URL (media module)."""

    async def find(self, url: str) -> ImageInfo | None: ...
