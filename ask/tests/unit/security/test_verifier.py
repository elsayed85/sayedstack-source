import asyncio
import uuid
from datetime import datetime

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from ask.platform.security.jwks import JwksCache, JwksUnavailableError
from ask.platform.security.verifier import InvalidTokenError, TokenVerifier
from tests.support.fakes import FakeClock
from tests.support.tokens import ADMIN_SUB, API, INTERNAL, ISSUER, JWKS_URL, TokenFactory


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def tokens(clock: FakeClock) -> TokenFactory:
    return TokenFactory(clock.now)


def make_verifier(
    tokens: TokenFactory, clock: FakeClock, fetches: list[str] | None = None, audience: str = API
) -> TokenVerifier:
    http = httpx.AsyncClient(transport=tokens.transport(fetches))
    return TokenVerifier(JwksCache(http, JWKS_URL, clock), issuer=ISSUER, audience=audience, clock=clock)


async def test_valid_token_gives_principal(tokens: TokenFactory, clock: FakeClock) -> None:
    principal = await make_verifier(tokens, clock).verify(tokens.admin())
    assert principal.sub == uuid.UUID(ADMIN_SUB)
    assert principal.has_scope("content:admin")
    assert not principal.has_scope("content")
    assert principal.login == "elsayed85"
    assert principal.client_id == "dashboard"


@pytest.mark.parametrize(
    ("overrides", "headers"),
    [
        ({"iss": "https://evil.test"}, None),
        ({"aud": [INTERNAL]}, None),
        ({"aud": None}, None),
        ({"exp": None}, None),
        ({"sub": "service:auth"}, None),
        ({}, {"typ": "JWT"}),
        ({}, {"kid": "unknown"}),
    ],
    ids=["issuer", "audience", "no-audience", "no-exp", "non-uuid-sub", "typ", "kid"],
)
async def test_rejected_tokens(
    tokens: TokenFactory, clock: FakeClock, overrides: dict[str, object], headers: dict[str, str] | None
) -> None:
    with pytest.raises(InvalidTokenError):
        await make_verifier(tokens, clock).verify(tokens.mint(headers=headers, **overrides))


async def test_expiry_allows_five_seconds_of_skew(tokens: TokenFactory, clock: FakeClock) -> None:
    verifier = make_verifier(tokens, clock)
    raw = tokens.admin()
    clock.advance(minutes=10, seconds=4)
    await verifier.verify(raw)
    clock.advance(seconds=2)
    with pytest.raises(InvalidTokenError):
        await verifier.verify(raw)


async def test_wrong_signature_rejected(tokens: TokenFactory, clock: FakeClock) -> None:
    other = ec.generate_private_key(ec.SECP256R1())
    forged = jwt.encode(
        tokens.claims(), other, algorithm="ES256", headers={"kid": tokens.kid, "typ": "at+jwt"}
    )
    with pytest.raises(InvalidTokenError):
        await make_verifier(tokens, clock).verify(forged)


@pytest.mark.parametrize("alg", ["HS256", "none"])
async def test_other_algorithms_rejected(tokens: TokenFactory, clock: FakeClock, alg: str) -> None:
    key = "s" * 32 if alg == "HS256" else ""
    raw = jwt.encode(tokens.claims(), key, algorithm=alg, headers={"kid": tokens.kid, "typ": "at+jwt"})
    with pytest.raises(InvalidTokenError):
        await make_verifier(tokens, clock).verify(raw)


async def test_garbage_rejected(tokens: TokenFactory, clock: FakeClock) -> None:
    with pytest.raises(InvalidTokenError):
        await make_verifier(tokens, clock).verify("not-a-jwt")


async def test_jwks_fetched_once_for_many_tokens(tokens: TokenFactory, clock: FakeClock) -> None:
    fetches: list[str] = []
    verifier = make_verifier(tokens, clock, fetches)
    for _ in range(5):
        await verifier.verify(tokens.admin())
    assert len(fetches) == 1


async def test_unknown_kid_refetches_at_most_once_a_minute(tokens: TokenFactory, clock: FakeClock) -> None:
    fetches: list[str] = []
    verifier = make_verifier(tokens, clock, fetches)
    await verifier.verify(tokens.admin())
    for _ in range(3):
        with pytest.raises(InvalidTokenError):
            await verifier.verify(tokens.mint(headers={"kid": "rotated"}))
    assert len(fetches) == 1  # the first fetch was under a minute ago
    clock.advance(seconds=61)
    with pytest.raises(InvalidTokenError):
        await verifier.verify(tokens.mint(headers={"kid": "rotated"}))
    assert len(fetches) == 2


async def test_jwks_refreshed_after_five_minutes(tokens: TokenFactory, clock: FakeClock) -> None:
    fetches: list[str] = []
    verifier = make_verifier(tokens, clock, fetches)
    await verifier.verify(tokens.admin())
    clock.advance(minutes=5, seconds=1)
    await verifier.verify(tokens.admin())
    assert len(fetches) == 2


async def test_jwks_outage_with_empty_cache_is_unavailable(clock: FakeClock) -> None:
    http = httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(502)))
    cache = JwksCache(http, JWKS_URL, clock)
    with pytest.raises(JwksUnavailableError):
        await cache.key_for("any")


async def test_jwks_outage_keeps_cached_keys(tokens: TokenFactory, clock: FakeClock) -> None:
    healthy = True

    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=tokens.jwks()) if healthy else httpx.Response(502)

    http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    verifier = TokenVerifier(JwksCache(http, JWKS_URL, clock), issuer=ISSUER, audience=API, clock=clock)
    await verifier.verify(tokens.admin())
    healthy = False
    clock.advance(minutes=6)
    await verifier.verify(tokens.admin())


class TickingClock(FakeClock):
    """Every reading is a millisecond later, as with a real clock under concurrent requests."""

    def now(self) -> datetime:
        self.advance(milliseconds=1)
        return super().now()


async def test_concurrent_misses_share_one_fetch(tokens: TokenFactory) -> None:
    fetches: list[str] = []

    async def slow(request: httpx.Request) -> httpx.Response:
        fetches.append(str(request.url))
        await asyncio.sleep(0.05)
        return httpx.Response(200, json=tokens.jwks())

    cache = JwksCache(httpx.AsyncClient(transport=httpx.MockTransport(slow)), JWKS_URL, TickingClock())
    await asyncio.gather(*(cache.key_for(tokens.kid) for _ in range(5)))
    assert len(fetches) == 1


async def test_service_subject_only_where_allowed(tokens: TokenFactory, clock: FakeClock) -> None:
    raw = tokens.mint(aud=INTERNAL, sub="service:auth", client_id="auth", scope="users:delete")
    http = httpx.AsyncClient(transport=tokens.transport())
    internal = TokenVerifier(
        JwksCache(http, JWKS_URL, clock),
        issuer=ISSUER,
        audience=INTERNAL,
        clock=clock,
        services={"service:auth"},
    )
    principal = await internal.verify(raw)
    assert (principal.service, principal.client_id) == ("service:auth", "auth")
    with pytest.raises(InvalidTokenError):
        await make_verifier(tokens, clock, audience=INTERNAL).verify(raw)
