"""Abuse limits (design §7.3, ADR 0019): how much one address may ask, and what refusing looks like."""

import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

HOUR = timedelta(hours=1)
DAY = timedelta(days=1)
BLOCK = timedelta(days=7)  # how long a spam decision blocks the address


@dataclass(frozen=True, slots=True)
class LimitPolicy:
    threads_per_hour: int = 5
    threads_per_day: int = 20
    messages_per_day: int = 60
    pending_member: int = 3
    pending_anonymous: int = 5


class RateLimitedError(Exception):
    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__(f"rate limited for {retry_after_seconds}s")
        self.retry_after_seconds = retry_after_seconds


class PendingLimitError(Exception):
    """Too many questions waiting for Sayed's review from this asker."""


class BlockedError(Exception):
    """The address was blocked for spam."""

    def __init__(self, until: datetime) -> None:
        super().__init__(f"blocked until {until.isoformat()}")
        self.until = until


def retry_after(times: Sequence[datetime], *, limit: int, window: timedelta, now: datetime) -> int | None:
    """Seconds until one more event fits `limit` per sliding `window`, or None when it fits now."""
    recent = sorted(t for t in times if t > now - window)
    if len(recent) < limit:
        return None
    frees_at = recent[len(recent) - limit] + window
    return max(1, math.ceil((frees_at - now).total_seconds()))
