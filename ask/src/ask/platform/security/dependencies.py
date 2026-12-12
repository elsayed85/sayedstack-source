"""FastAPI dependencies that require a bearer token with a scope (RFC 6750 error responses)."""

import logging
from collections.abc import Awaitable, Callable

from fastapi import Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ask.platform.errors import Problem
from ask.platform.logging import bind_context
from ask.platform.security.jwks import JwksUnavailableError
from ask.platform.security.verifier import InvalidTokenError, Principal, TokenVerifier

log = logging.getLogger("ask.security")

_bearer = HTTPBearer(auto_error=False, description="Access token from auth.sayedstack.com")


class Authenticator:
    def __init__(self, verifier: TokenVerifier, realm: str) -> None:
        self._verifier = verifier
        self._realm = realm

    async def _check(self, credentials: HTTPAuthorizationCredentials, scope: str) -> Principal:
        try:
            principal = await self._verifier.verify(credentials.credentials)
        except InvalidTokenError as exc:
            log.info("token rejected", extra={"reason": str(exc)})
            raise Problem(
                401,
                "invalid-token",
                "The access token is not valid",
                headers={"WWW-Authenticate": f'Bearer realm="{self._realm}", error="invalid_token"'},
            ) from None
        except JwksUnavailableError:
            log.exception("cannot verify tokens: JWKS unavailable")
            raise Problem(503, "auth-unavailable", "Token verification is temporarily unavailable") from None
        bind_context(sub=str(principal.sub))
        if not principal.has_scope(scope):
            raise Problem(
                403,
                "insufficient-scope",
                "The access token lacks the required scope",
                detail=f"This endpoint needs the {scope} scope.",
                headers={
                    "WWW-Authenticate": (
                        f'Bearer realm="{self._realm}", error="insufficient_scope", scope="{scope}"'
                    )
                },
            )
        return principal

    def require(self, scope: str) -> Callable[..., Awaitable[Principal]]:
        """A dependency that returns the caller, or answers 401/403/503."""

        async def dependency(
            credentials: HTTPAuthorizationCredentials | None = Security(_bearer),  # noqa: B008
        ) -> Principal:
            if credentials is None:
                raise Problem(
                    401,
                    "unauthenticated",
                    "A bearer token is required",
                    headers={"WWW-Authenticate": f'Bearer realm="{self._realm}"'},
                )
            return await self._check(credentials, scope)

        return dependency

    def optional(self, scope: str) -> Callable[..., Awaitable[Principal | None]]:
        """Like `require`, but no token at all means an anonymous caller (None). A token that is sent must
        be valid and carry the scope: a broken token is never silently treated as anonymous."""

        async def dependency(
            credentials: HTTPAuthorizationCredentials | None = Security(_bearer),  # noqa: B008
        ) -> Principal | None:
            return None if credentials is None else await self._check(credentials, scope)

        return dependency
