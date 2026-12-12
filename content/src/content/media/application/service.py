"""Upload and list media. Files go to storage outside any database transaction."""

import asyncio
import hashlib
import uuid
from collections.abc import Callable
from dataclasses import dataclass

from content.media.application.ports import (
    DuplicateMediaError,
    Inspector,
    MediaRepository,
    MediaStorage,
    Transactions,
)
from content.media.domain.errors import TooLargeError
from content.media.domain.media import Media, clean_filename, storage_key
from content.platform.clock import Clock
from content.platform.pagination import Page, PageRequest


@dataclass(frozen=True, slots=True)
class Uploaded:
    media: Media
    created: bool


class MediaService:
    def __init__(
        self,
        *,
        tx: Transactions,
        media: MediaRepository,
        storage: MediaStorage,
        inspector: Inspector,
        clock: Clock,
        public_base_url: str,
        max_bytes: int,
        new_id: Callable[[], uuid.UUID] = uuid.uuid7,
    ) -> None:
        self._tx = tx
        self._media = media
        self._storage = storage
        self._inspector = inspector
        self._clock = clock
        self._base = public_base_url.rstrip("/")
        self.max_bytes = max_bytes
        self._new_id = new_id

    async def upload(self, uploader: uuid.UUID, filename: str, data: bytes) -> Uploaded:
        if len(data) > self.max_bytes:
            raise TooLargeError(self.max_bytes)
        inspected = await asyncio.to_thread(
            self._inspector.inspect, data
        )  # Pillow decodes: keep it off the loop
        digest = hashlib.sha256(data).hexdigest()
        if existing := await self._existing(digest):
            return Uploaded(existing, created=False)

        key = storage_key(digest, inspected.ext)
        await self._storage.put(key, data, inspected.content_type)
        media = Media(
            id=self._new_id(),
            storage_key=key,
            url=f"{self._base}/{key}",
            content_type=inspected.content_type,
            size_bytes=len(data),
            width=inspected.width,
            height=inspected.height,
            sha256=digest,
            original_filename=clean_filename(filename),
            uploaded_by=uploader,
            created_at=self._clock.now(),
        )
        try:
            async with self._tx.transaction():
                await self._media.add(media)
        except DuplicateMediaError:
            # A concurrent upload of the same bytes won; the stored object is identical.
            if existing := await self._existing(digest):
                return Uploaded(existing, created=False)
            raise
        return Uploaded(media, created=True)

    async def _existing(self, digest: str) -> Media | None:
        async with self._tx.transaction():
            return await self._media.by_sha256(digest)

    async def list(self, page: PageRequest) -> Page[Media]:
        async with self._tx.transaction():
            return await self._media.list(page)

    async def find_by_url(self, url: str) -> Media | None:
        async with self._tx.transaction():
            return await self._media.by_url(url)
