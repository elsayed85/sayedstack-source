"""Auth's signing keys, fetched from its JWKS URL and cached by `kid` (auth/docs/client-integration.md)."""

import asyncio
import logging
from datetime import datetime, timedelta

import httpx
from jwt import PyJWK, PyJWKError

from content.platform.clock import Clock

log = logging.getLogger("content.security.jwks")

CACHE_TTL = timedelta(minutes=5)
MIN_REFETCH_INTERVAL = timedelta(minutes=1)


class UnknownKeyError(LookupError):
    """No key with this `kid` in the JWKS, even after a refetch."""


class JwksUnavailableError(RuntimeError):
    """The JWKS could not be fetched and no keys are cached."""


class JwksCache:
    def __init__(self, http: httpx.AsyncClient, url: str, clock: Clock) -> None:
        self._http = http
        self._url = url
        self._clock = clock
        self._keys: dict[str, PyJWK] | None = None
        self._fetched_at: datetime | None = None
        self._attempted_at: datetime | None = None
        self._settled_at: datetime | None = None  # when the last fetch finished, either way
        self._lock = asyncio.Lock()

    async def key_for(self, kid: str) -> PyJWK:
        now = self._clock.now()
        if self._keys is None or self._fetched_at is None or now - self._fetched_at >= CACHE_TTL:
            await self._refresh(now)
        assert self._keys is not None
        key = self._keys.get(kid)
        if key is None and self._may_refetch(now):
            # A new kid usually means Auth rotated its key; look again, but not more than once a minute.
            await self._refresh(now)
            key = self._keys.get(kid)
        if key is None:
            raise UnknownKeyError(kid)
        return key

    def _may_refetch(self, now: datetime) -> bool:
        return self._attempted_at is None or now - self._attempted_at >= MIN_REFETCH_INTERVAL

    async def _refresh(self, now: datetime) -> None:
        async with self._lock:
            if self._settled_at is not None and self._settled_at >= now:
                # A fetch finished while this request waited for the lock: use its result.
                if self._keys is None:
                    raise JwksUnavailableError("the key set could not be fetched")
                return
            self._attempted_at = now
            try:
                await self._fetch(now)
            finally:
                self._settled_at = self._clock.now()

    async def _fetch(self, now: datetime) -> None:
        try:
            res = await self._http.get(self._url, timeout=5.0)
            res.raise_for_status()
            keys: dict[str, PyJWK] = {}
            for jwk in res.json().get("keys", []):
                if jwk.get("kid") and jwk.get("kty") == "EC":
                    keys[jwk["kid"]] = PyJWK(jwk, algorithm="ES256")
        except (httpx.HTTPError, ValueError, PyJWKError) as exc:
            if self._keys is None:
                raise JwksUnavailableError(str(exc)) from exc
            # Keep verifying with the keys we have; retry on the next miss or after the TTL.
            log.warning("JWKS refresh failed; using cached keys", extra={"error": str(exc)})
            self._fetched_at = now
            return
        self._keys = keys
        self._fetched_at = now
