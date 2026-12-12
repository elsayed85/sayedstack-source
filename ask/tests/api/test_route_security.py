"""Every route is classified, and each class gets exactly the access it should (design §12)."""

import re
import uuid

from tests.support.api import Api
from tests.support.tokens import INTERNAL

PUBLIC = {
    ("GET", "/health"),
    ("GET", "/ready"),
    ("GET", "/ask/v1/questions"),
    ("GET", "/ask/v1/questions/{thread_id}"),
    ("GET", "/ask/v1/topics"),
}
ASKER = {  # anonymous with a return key, or a member; a token that is sent must carry questions:write
    ("POST", "/ask/v1/threads"),
    ("GET", "/ask/v1/threads/by-key"),
    ("GET", "/ask/v1/threads/{thread_id}"),
    ("PUT", "/ask/v1/threads/{thread_id}"),
    ("DELETE", "/ask/v1/threads/{thread_id}"),
    ("POST", "/ask/v1/threads/{thread_id}/messages"),
    ("POST", "/ask/v1/threads/{thread_id}/seen"),
}
MEMBER = {
    ("GET", "/ask/v1/threads/mine"),
    ("GET", "/ask/v1/me/alerts"),
    ("POST", "/ask/v1/threads/{thread_id}/claim"),
}
LIKER = {
    ("PUT", "/ask/v1/questions/{thread_id}/like"),
    ("DELETE", "/ask/v1/questions/{thread_id}/like"),
    ("GET", "/ask/v1/me/likes"),
}
INTERNAL_ROUTES = {("POST", "/internal/v1/user-deletions"), ("GET", "/internal/v1/users/{sub}/export")}


def routes(api: Api) -> set[tuple[str, str]]:
    """Every operation, read from the OpenAPI document (no route is hidden from it)."""
    doc = api.app.openapi()
    return {(method.upper(), path) for path, ops in doc["paths"].items() for method in ops}


def admin_routes(api: Api) -> set[tuple[str, str]]:
    return {r for r in routes(api) if r[1].startswith("/ask/v1/admin/")}


def url(path: str) -> str:
    return re.sub(r"\{[a-z_]+\}", str(uuid.uuid7()), path)


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def test_every_route_is_classified(api: Api) -> None:
    classified = PUBLIC | ASKER | MEMBER | LIKER | INTERNAL_ROUTES | admin_routes(api)
    assert routes(api) == classified
    assert all(not r[1].startswith("/internal/") for r in routes(api) - INTERNAL_ROUTES)


async def test_admin_routes_401_403_401(api: Api) -> None:
    internal = api.tokens.mint(aud=INTERNAL, scope="ask:admin", sub="service:auth", client_id="auth")
    assert admin_routes(api)
    for method, path in admin_routes(api):
        assert (await api.client.request(method, url(path))).status_code == 401, path
        assert (await api.client.request(method, url(path), headers=api.member())).status_code == 403, path
        assert (await api.client.request(method, url(path), headers=bearer(internal))).status_code == 401, (
            path
        )


async def test_member_routes_need_questions_write(api: Api) -> None:
    likes_only = api.tokens.mint(scope="account votes:write", role="member")
    for method, path in MEMBER:
        assert (await api.client.request(method, url(path))).status_code == 401, path
        assert (await api.client.request(method, url(path), headers=bearer(likes_only))).status_code == 403, (
            path
        )
    for method, path in ASKER:
        assert (await api.client.request(method, url(path), headers=bearer(likes_only))).status_code == 403, (
            path
        )


async def test_like_routes_need_votes_write(api: Api) -> None:
    ask_only = api.tokens.mint(scope="account questions:write", role="member")
    for method, path in LIKER:
        assert (await api.client.request(method, url(path))).status_code == 401, path
        assert (await api.client.request(method, url(path), headers=bearer(ask_only))).status_code == 403, (
            path
        )


async def test_asker_routes_hide_threads_they_do_not_own(api: Api) -> None:
    for method, path in ASKER - {("POST", "/ask/v1/threads")}:
        res = await api.client.request(method, url(path), json={"body": "x"})
        assert res.status_code == 404, (method, path, res.text)
