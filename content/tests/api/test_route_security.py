"""Every route is either public or admin-only. A new route fails here until it is classified."""

import re
from typing import Any

import pytest

from tests.support.api import Api
from tests.support.tokens import INTERNAL

PUBLIC = {
    ("GET", "/health"),
    ("GET", "/ready"),
    ("GET", "/content/v1/posts"),
    ("GET", "/content/v1/posts/{lang}/{slug}"),
    ("GET", "/content/v1/posts/by-id/{post_id}"),
    ("GET", "/content/v1/topics"),
    ("GET", "/content/v1/series"),
    ("GET", "/content/v1/series/{lang}/{slug}"),
    ("GET", "/content/v1/previews/{preview_id}"),
}
ADMIN_PREFIX = "/content/v1/admin/"
SAMPLE = {"lang": "en", "slug": "x", "post_id": "0193f3c4-0000-7000-8000-00000000000a"}
SAMPLE_ID = "0193f3c4-0000-7000-8000-00000000000b"


def routes(api: Api) -> set[tuple[str, str]]:
    app = api.client._transport.app  # type: ignore[attr-defined]
    doc = app.openapi()
    return {(method.upper(), path) for path, ops in doc["paths"].items() for method in ops}


def url(path: str) -> str:
    return re.sub(r"\{(\w+)\}", lambda m: SAMPLE.get(m.group(1), SAMPLE_ID), path)


async def call(api: Api, method: str, path: str, headers: dict[str, str]) -> int:
    body: dict[str, Any] = {"json": {}} if method in {"POST", "PUT"} else {}
    res = await api.client.request(method, url(path), headers=headers, **body)
    return res.status_code


async def test_every_route_is_classified(api: Api) -> None:
    unclassified = {r for r in routes(api) if r not in PUBLIC and not r[1].startswith(ADMIN_PREFIX)}
    assert unclassified == set()
    assert routes(api) >= PUBLIC, "a public route was removed: update PUBLIC"


async def test_admin_routes_need_the_admin_scope_on_the_api_audience(api: Api) -> None:
    admin_routes = sorted(r for r in routes(api) if r[1].startswith(ADMIN_PREFIX))
    assert len(admin_routes) >= 17
    internal = {"Authorization": f"Bearer {api.tokens.mint(aud=INTERNAL)}"}
    failures: list[tuple[str, str, object]] = []
    for method, path in admin_routes:
        got = (
            await call(api, method, path, {}),
            await call(api, method, path, api.member()),
            await call(api, method, path, internal),
        )
        if got != (401, 403, 401):
            failures.append((method, path, got))
        admin = await call(api, method, path, api.admin())
        if admin in {401, 403}:
            failures.append((method, path, admin))
    assert failures == []


@pytest.mark.parametrize(("method", "path"), sorted(PUBLIC - {("GET", "/ready")}))
async def test_public_routes_need_no_token(api: Api, method: str, path: str) -> None:
    assert await call(api, method, path, {}) in {200, 404}
