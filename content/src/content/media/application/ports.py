"""What the media use cases need from the outside world."""

from contextlib import AbstractAsyncContextManager
from typing import Protocol

from content.media.domain.media import Inspected, Media
from content.platform.pagination import Page, PageRequest


class Transactions(Protocol):
    def transaction(self) -> AbstractAsyncContextManager[None]: ...


class DuplicateMediaError(Exception):
    """Another upload stored the same bytes first."""


class MediaRepository(Protocol):
    async def add(self, media: Media) -> None:
        """Raises DuplicateMediaError when the sha256 is already stored."""

    async def by_sha256(self, sha256: str) -> Media | None: ...

    async def by_url(self, url: str) -> Media | None: ...

    async def list(self, page: PageRequest) -> Page[Media]: ...


class MediaStorage(Protocol):
    async def put(self, key: str, data: bytes, content_type: str) -> None: ...


class Inspector(Protocol):
    def inspect(self, data: bytes) -> Inspected:
        """Raises UnsupportedMediaError, CorruptImageError or UnsafeSvgError."""
        ...
