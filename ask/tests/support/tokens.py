"""Mints access tokens the way Auth does (ES256, typ at+jwt, kid), with a key generated for the test run."""

import json
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric import ec
from jwt.algorithms import ECAlgorithm

ISSUER = "https://auth.sayedstack.com"
API = "https://api.sayedstack.com"
INTERNAL = "https://api.sayedstack.com/internal"
JWKS_URL = f"{ISSUER}/jwks.json"
ADMIN_SCOPES = "account ask:admin content:admin questions:write votes:write"
MEMBER_SCOPES = "account questions:write votes:write"
ADMIN_SUB = "0193f3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d"


class TokenFactory:
    def __init__(self, now: Callable[[], datetime], kid: str = "test-key-1") -> None:
        self._now = now
        self.kid = kid
        self.key = ec.generate_private_key(ec.SECP256R1())

    def jwks(self) -> dict[str, Any]:
        jwk = json.loads(ECAlgorithm.to_jwk(self.key.public_key()))
        jwk.update({"kid": self.kid, "use": "sig", "alg": "ES256"})
        return {"keys": [jwk]}

    def claims(self, **overrides: Any) -> dict[str, Any]:
        now = self._now()
        claims: dict[str, Any] = {
            "iss": ISSUER,
            "sub": ADMIN_SUB,
            "aud": [API, ISSUER],
            "client_id": "dashboard",
            "scope": ADMIN_SCOPES,
            "role": "admin",
            "name": "Sayed",
            "login": "elsayed85",
            "picture": "https://avatars.githubusercontent.com/u/1",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=10)).timestamp()),
            "jti": str(uuid.uuid7()),
        }
        claims.update(overrides)
        return {k: v for k, v in claims.items() if v is not None}

    def mint(self, *, headers: dict[str, Any] | None = None, **overrides: Any) -> str:
        hdrs = {"kid": self.kid, "typ": "at+jwt", **(headers or {})}
        return jwt.encode(self.claims(**overrides), self.key, algorithm="ES256", headers=hdrs)

    def admin(self) -> str:
        return self.mint()

    def member(self, sub: str = "0193f3c4-0000-7000-8000-000000000002") -> str:
        return self.mint(sub=sub, scope=MEMBER_SCOPES, role="member", client_id="ask")

    def transport(self, counter: list[str] | None = None) -> httpx.MockTransport:
        """Serves this factory's JWKS at JWKS_URL; records each fetch in `counter`."""

        def handler(request: httpx.Request) -> httpx.Response:
            if str(request.url) != JWKS_URL:
                return httpx.Response(404)
            if counter is not None:
                counter.append(str(request.url))
            return httpx.Response(200, json=self.jwks())

        return httpx.MockTransport(handler)
