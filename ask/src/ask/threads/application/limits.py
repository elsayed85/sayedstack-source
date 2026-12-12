"""Applies the limit policy inside the use case's transaction: check, then record."""

import uuid
from datetime import datetime
from typing import Literal, Protocol

from ask.platform.clock import Clock
from ask.threads.application.ports import Asker
from ask.threads.domain.limits import (
    DAY,
    HOUR,
    BlockedError,
    LimitPolicy,
    PendingLimitError,
    RateLimitedError,
    retry_after,
)
from ask.threads.domain.thread import Kind

Action = Literal["thread", "message"]


class IpEvents(Protocol):
    async def lock(self, key: bytes) -> None:
        """Serialises checks for one address until the transaction ends (no racing past a limit)."""
        ...

    async def times(self, ip_hash: bytes, action: Action, since: datetime) -> list[datetime]: ...

    async def record(self, ip_hash: bytes, action: Action, now: datetime) -> None: ...

    async def blocked_until(self, ip_hash: bytes, now: datetime) -> datetime | None: ...


class PendingCounter(Protocol):
    async def pending_count(self, *, sub: uuid.UUID | None, ip_hash: bytes | None) -> int: ...


class LimitService:
    def __init__(self, policy: LimitPolicy, events: IpEvents, pending: PendingCounter, clock: Clock) -> None:
        self._policy = policy
        self._events = events
        self._pending = pending
        self._clock = clock

    async def _guard(self, ip_hash: bytes, now: datetime) -> None:
        await self._events.lock(ip_hash)
        until = await self._events.blocked_until(ip_hash, now)
        if until is not None:
            raise BlockedError(until)

    async def before_thread(self, asker: Asker, kind: Kind) -> None:
        now = self._clock.now()
        p = self._policy
        if asker.sub is not None:  # the pending cap counts per member, whichever address they use
            await self._events.lock(asker.sub.bytes)
        if asker.ip_hash is not None:
            await self._guard(asker.ip_hash, now)
            times = await self._events.times(asker.ip_hash, "thread", now - DAY)
            waits = [
                retry_after(times, limit=p.threads_per_hour, window=HOUR, now=now),
                retry_after(times, limit=p.threads_per_day, window=DAY, now=now),
            ]
            if any(w is not None for w in waits):
                raise RateLimitedError(max(w for w in waits if w is not None))
        if kind is Kind.QUESTION:
            cap = p.pending_member if asker.sub is not None else p.pending_anonymous
            if await self._pending.pending_count(sub=asker.sub, ip_hash=asker.ip_hash) >= cap:
                raise PendingLimitError
        if asker.ip_hash is not None:
            await self._events.record(asker.ip_hash, "thread", now)

    async def before_message(self, asker: Asker) -> None:
        if asker.ip_hash is None:
            return
        now = self._clock.now()
        await self._guard(asker.ip_hash, now)
        times = await self._events.times(asker.ip_hash, "message", now - DAY)
        wait = retry_after(times, limit=self._policy.messages_per_day, window=DAY, now=now)
        if wait is not None:
            raise RateLimitedError(wait)
        await self._events.record(asker.ip_hash, "message", now)
