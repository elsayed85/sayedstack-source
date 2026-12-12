"""Asks Content whether a post is published, and what it looks like now (GET /posts/by-id/{id})."""

import logging
import uuid

import httpx

from ask.threads.application.ports import PostLookupUnavailableError
from ask.threads.domain.thread import PostRef

log = logging.getLogger("ask.content")


class ContentPostLookup:
    def __init__(self, client: httpx.AsyncClient, base_url: str, *, timeout: float) -> None:
        self._client = client
        self._base = base_url.rstrip("/")
        self._timeout = timeout

    async def find(self, post_id: uuid.UUID) -> PostRef | None:
        try:
            res = await self._client.get(f"{self._base}/posts/by-id/{post_id}", timeout=self._timeout)
        except httpx.HTTPError as exc:
            log.warning("content lookup failed", extra={"error": type(exc).__name__})
            raise PostLookupUnavailableError from exc
        if res.status_code == 404:
            return None
        if res.status_code != 200:
            log.warning("content lookup answered %s", res.status_code)
            raise PostLookupUnavailableError
        try:
            body = res.json()
            return PostRef(
                post_id=uuid.UUID(body["id"]), lang=body["lang"], slug=body["slug"], title=body["title"]
            )
        except (ValueError, KeyError, TypeError) as exc:
            raise PostLookupUnavailableError from exc
