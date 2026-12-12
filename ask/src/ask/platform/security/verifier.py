"""Access-token verification: ES256 only, `typ: at+jwt`, issuer, audience, expiry, signature."""

import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

import jwt

from ask.platform.clock import Clock
from ask.platform.security.jwks import JwksCache, UnknownKeyError

LEEWAY = timedelta(seconds=5)
TOKEN_TYPE = "at+jwt"  # noqa: S105 (a JWT type, not a secret)


class InvalidTokenError(Exception):
    """The token must not be trusted. The message is for logs, never for the response."""


@dataclass(frozen=True, slots=True)
class Principal:
    """Who is calling. Authorize by scope for actions and by `sub` for ownership, never by login or name."""

    sub: uuid.UUID
    scopes: frozenset[str]
    client_id: str
    role: str
    name: str
    login: str
    picture: str | None
    service: str | None = None  # "service:auth" on Auth's internal hook tokens; then sub is the nil UUID

    def has_scope(self, scope: str) -> bool:
        return scope in self.scopes


class TokenVerifier:
    def __init__(
        self,
        jwks: JwksCache,
        *,
        issuer: str,
        audience: str,
        clock: Clock,
        services: frozenset[str] | set[str] = frozenset(),
    ) -> None:
        self._services = frozenset(services)
        self._jwks = jwks
        self._issuer = issuer
        self._audience = audience
        self._clock = clock

    async def verify(self, raw: str) -> Principal:
        try:
            header = jwt.get_unverified_header(raw)
        except jwt.PyJWTError as exc:
            raise InvalidTokenError("malformed token") from exc
        if header.get("alg") != "ES256":
            raise InvalidTokenError("alg must be ES256")
        if header.get("typ") != TOKEN_TYPE:
            raise InvalidTokenError("typ must be at+jwt")
        kid = header.get("kid")
        if not isinstance(kid, str) or not kid:
            raise InvalidTokenError("kid missing")
        try:
            key = await self._jwks.key_for(kid)
        except UnknownKeyError as exc:
            raise InvalidTokenError("unknown kid") from exc

        try:
            # Time claims are checked below against the injected clock.
            claims: dict[str, Any] = jwt.decode(
                raw,
                key.key,
                algorithms=["ES256"],
                audience=self._audience,
                issuer=self._issuer,
                options={
                    "require": ["iss", "sub", "aud", "exp", "iat"],
                    "verify_exp": False,
                    "verify_iat": False,
                    "verify_nbf": False,
                },
            )
        except jwt.PyJWTError as exc:
            raise InvalidTokenError(str(exc)) from exc

        now = self._clock.now().timestamp()
        exp = claims["exp"]
        if not isinstance(exp, int | float) or exp + LEEWAY.total_seconds() <= now:
            raise InvalidTokenError("expired")
        service = claims["sub"] if claims["sub"] in self._services else None
        try:
            sub = uuid.UUID(int=0) if service else uuid.UUID(str(claims["sub"]))
        except ValueError as exc:
            raise InvalidTokenError("sub is not a user id") from exc

        def text(name: str) -> str:
            value = claims.get(name, "")
            return value if isinstance(value, str) else ""

        return Principal(
            sub=sub,
            scopes=frozenset(text("scope").split()),
            client_id=text("client_id"),
            role=text("role"),
            name=text("name") or text("login"),
            login=text("login"),
            picture=text("picture") or None,
            service=service,
        )
