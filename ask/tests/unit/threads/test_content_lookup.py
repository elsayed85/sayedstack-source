import uuid

import httpx
import pytest

from ask.threads.adapters.content import ContentPostLookup
from ask.threads.application.ports import PostLookupUnavailableError

BASE = "http://content.test/content/v1"
POST_ID = uuid.UUID("0193f3c4-0000-7000-8000-0000000000aa")


def lookup(handler: httpx.MockTransport) -> ContentPostLookup:
    return ContentPostLookup(httpx.AsyncClient(transport=handler), BASE, timeout=1.0)


async def test_found_maps_to_post_ref() -> None:
    body = {"id": str(POST_ID), "lang": "de", "slug": "grenzen", "title": "Grenzen", "translations": []}
    found = await lookup(httpx.MockTransport(lambda r: httpx.Response(200, json=body))).find(POST_ID)
    assert found is not None
    assert (found.post_id, found.lang, found.slug, found.title) == (POST_ID, "de", "grenzen", "Grenzen")


async def test_404_is_none() -> None:
    assert await lookup(httpx.MockTransport(lambda r: httpx.Response(404))).find(POST_ID) is None


@pytest.mark.parametrize("status", [500, 503, 429])
async def test_errors_are_unavailable(status: int) -> None:
    with pytest.raises(PostLookupUnavailableError):
        await lookup(httpx.MockTransport(lambda r: httpx.Response(status))).find(POST_ID)


async def test_timeouts_are_unavailable() -> None:
    def boom(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    with pytest.raises(PostLookupUnavailableError):
        await lookup(httpx.MockTransport(boom)).find(POST_ID)


async def test_requests_the_by_id_route() -> None:
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url))
        return httpx.Response(404)

    await lookup(httpx.MockTransport(handler)).find(POST_ID)
    assert seen == [f"{BASE}/posts/by-id/{POST_ID}"]
