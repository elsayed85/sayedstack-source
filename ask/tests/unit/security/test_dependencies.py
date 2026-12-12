from typing import Annotated

import httpx
import pytest
from fastapi import Depends, FastAPI

from ask.platform.errors import install_error_handlers
from ask.platform.http import RequestContextMiddleware
from ask.platform.security.dependencies import Authenticator
from ask.platform.security.jwks import JwksCache
from ask.platform.security.verifier import Principal, TokenVerifier
from tests.support.fakes import FakeClock
from tests.support.tokens import API, INTERNAL, ISSUER, JWKS_URL, TokenFactory

clock = FakeClock()
tokens = TokenFactory(clock.now)


def build(transport: httpx.AsyncBaseTransport) -> httpx.AsyncClient:
    verifier = TokenVerifier(
        JwksCache(httpx.AsyncClient(transport=transport), JWKS_URL, clock),
        issuer=ISSUER,
        audience=API,
        clock=clock,
    )
    auth = Authenticator(verifier, realm="api.sayedstack.com")
    app = FastAPI()
    install_error_handlers(app)
    app.add_middleware(RequestContextMiddleware)

    @app.get("/admin")
    async def admin(p: Annotated[Principal, Depends(auth.require("content:admin"))]) -> dict[str, str]:
        return {"sub": str(p.sub)}

    @app.get("/maybe")
    async def maybe(
        p: Annotated[Principal | None, Depends(auth.optional("questions:write"))],
    ) -> dict[str, str]:
        return {"sub": str(p.sub) if p else "anonymous"}

    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")


@pytest.fixture
def client() -> httpx.AsyncClient:
    return build(tokens.transport())


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def test_missing_token_is_401(client: httpx.AsyncClient) -> None:
    res = await client.get("/admin")
    assert res.status_code == 401
    assert res.json()["type"].endswith("/problems/unauthenticated")
    assert res.headers["www-authenticate"] == 'Bearer realm="api.sayedstack.com"'


async def test_invalid_token_is_401_invalid_token(client: httpx.AsyncClient) -> None:
    res = await client.get("/admin", headers=bearer(tokens.mint(aud=[INTERNAL])))
    assert res.status_code == 401
    assert res.json()["type"].endswith("/problems/invalid-token")
    assert 'error="invalid_token"' in res.headers["www-authenticate"]


async def test_missing_scope_is_403(client: httpx.AsyncClient) -> None:
    res = await client.get("/admin", headers=bearer(tokens.member()))
    assert res.status_code == 403
    assert res.json()["type"].endswith("/problems/insufficient-scope")
    assert 'scope="content:admin"' in res.headers["www-authenticate"]


async def test_admin_token_passes(client: httpx.AsyncClient) -> None:
    res = await client.get("/admin", headers=bearer(tokens.admin()))
    assert res.status_code == 200


async def test_jwks_down_is_503() -> None:
    client = build(httpx.MockTransport(lambda _: httpx.Response(500)))
    res = await client.get("/admin", headers=bearer(tokens.admin()))
    assert res.status_code == 503
    assert res.json()["type"].endswith("/problems/auth-unavailable")


async def test_optional_without_token_is_anonymous(client: httpx.AsyncClient) -> None:
    res = await client.get("/maybe")
    assert res.json() == {"sub": "anonymous"}


async def test_optional_with_invalid_token_is_401_not_anonymous(client: httpx.AsyncClient) -> None:
    res = await client.get("/maybe", headers=bearer("not-a-token"))
    assert res.status_code == 401


async def test_optional_checks_the_scope(client: httpx.AsyncClient) -> None:
    res = await client.get("/maybe", headers=bearer(tokens.mint(scope="account", role="member")))
    assert res.status_code == 403
    assert (await client.get("/maybe", headers=bearer(tokens.member()))).json()["sub"] != "anonymous"
