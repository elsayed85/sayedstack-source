"""Abuse limits (design §7.3): per-IP windows, pending caps and blocks, with in-memory fakes."""

import uuid
from datetime import datetime, timedelta

import pytest

from ask.threads.application.limits import LimitService
from ask.threads.application.ports import Asker
from ask.threads.domain.limits import (
    BlockedError,
    LimitPolicy,
    PendingLimitError,
    RateLimitedError,
    retry_after,
)
from ask.threads.domain.thread import Kind
from tests.support.fakes import FakeClock

IP = b"\x01" * 32
OTHER_IP = b"\x02" * 32
SUB = uuid.UUID("0193f3c4-0000-7000-8000-000000000002")


class FakeEvents:
    def __init__(self) -> None:
        self.events: list[tuple[bytes, str, datetime]] = []
        self.blocks: dict[bytes, datetime] = {}
        self.locked: list[bytes] = []

    async def lock(self, key: bytes) -> None:
        self.locked.append(key)

    async def times(self, ip_hash: bytes, action: str, since: datetime) -> list[datetime]:
        return [t for h, a, t in self.events if h == ip_hash and a == action and t > since]

    async def record(self, ip_hash: bytes, action: str, now: datetime) -> None:
        self.events.append((ip_hash, action, now))

    async def blocked_until(self, ip_hash: bytes, now: datetime) -> datetime | None:
        until = self.blocks.get(ip_hash)
        return until if until is not None and until > now else None


class FakePending:
    def __init__(self) -> None:
        self.member: dict[uuid.UUID, int] = {}
        self.anonymous: dict[bytes, int] = {}

    async def pending_count(self, *, sub: uuid.UUID | None, ip_hash: bytes | None) -> int:
        if sub is not None:
            return self.member.get(sub, 0)
        return self.anonymous.get(ip_hash or b"", 0)


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def events() -> FakeEvents:
    return FakeEvents()


@pytest.fixture
def pending() -> FakePending:
    return FakePending()


@pytest.fixture
def limits(clock: FakeClock, events: FakeEvents, pending: FakePending) -> LimitService:
    return LimitService(LimitPolicy(), events, pending, clock)


ANON = Asker(ip_hash=IP)


def test_policy_defaults_are_the_design_values() -> None:
    assert LimitPolicy() == LimitPolicy(
        threads_per_hour=5, threads_per_day=20, messages_per_day=60, pending_member=3, pending_anonymous=5
    )


def test_retry_after_is_when_the_oldest_counted_event_leaves_the_window() -> None:
    now = datetime(2026, 12, 6, 12, 0)
    times = [now - timedelta(minutes=m) for m in (50, 40, 30)]
    assert retry_after(times, limit=4, window=timedelta(hours=1), now=now) is None
    assert retry_after(times, limit=3, window=timedelta(hours=1), now=now) == 600
    assert retry_after(times, limit=2, window=timedelta(hours=1), now=now) == 1200


async def test_sixth_thread_in_an_hour_429_with_retry_after(limits: LimitService, clock: FakeClock) -> None:
    for _ in range(5):
        await limits.before_thread(ANON, Kind.CONVERSATION)
        clock.advance(minutes=1)
    with pytest.raises(RateLimitedError) as exc:
        await limits.before_thread(ANON, Kind.CONVERSATION)
    assert exc.value.retry_after_seconds == 55 * 60


async def test_hour_window_slides(limits: LimitService, clock: FakeClock) -> None:
    for _ in range(5):
        await limits.before_thread(ANON, Kind.CONVERSATION)
    clock.advance(minutes=61)
    await limits.before_thread(ANON, Kind.CONVERSATION)


async def test_daily_cap_20(limits: LimitService, clock: FakeClock) -> None:
    for _ in range(20):
        await limits.before_thread(ANON, Kind.CONVERSATION)
        clock.advance(minutes=13)
    with pytest.raises(RateLimitedError) as exc:
        await limits.before_thread(ANON, Kind.CONVERSATION)
    assert exc.value.retry_after_seconds > 3600


async def test_limits_are_per_ip(limits: LimitService) -> None:
    for _ in range(5):
        await limits.before_thread(ANON, Kind.CONVERSATION)
    await limits.before_thread(Asker(ip_hash=OTHER_IP), Kind.CONVERSATION)


async def test_messages_per_day_60(limits: LimitService, clock: FakeClock) -> None:
    for _ in range(60):
        await limits.before_message(ANON)
        clock.advance(seconds=30)
    with pytest.raises(RateLimitedError):
        await limits.before_message(ANON)
    clock.advance(hours=24)
    await limits.before_message(ANON)


async def test_member_pending_cap_3_but_conversations_not_counted(
    limits: LimitService, pending: FakePending
) -> None:
    member = Asker(sub=SUB, ip_hash=IP)
    pending.member[SUB] = 3
    with pytest.raises(PendingLimitError):
        await limits.before_thread(member, Kind.QUESTION)
    await limits.before_thread(member, Kind.CONVERSATION)
    pending.member[SUB] = 2
    await limits.before_thread(member, Kind.QUESTION)


async def test_anonymous_pending_cap_5_per_ip(limits: LimitService, pending: FakePending) -> None:
    pending.anonymous[IP] = 5
    with pytest.raises(PendingLimitError):
        await limits.before_thread(ANON, Kind.QUESTION)
    await limits.before_thread(Asker(ip_hash=OTHER_IP), Kind.QUESTION)


async def test_blocked_ip_403_until_expiry(
    limits: LimitService, events: FakeEvents, clock: FakeClock
) -> None:
    events.blocks[IP] = clock.now() + timedelta(days=7)
    with pytest.raises(BlockedError):
        await limits.before_thread(ANON, Kind.QUESTION)
    with pytest.raises(BlockedError):
        await limits.before_message(ANON)
    clock.advance(days=7, seconds=1)
    await limits.before_thread(ANON, Kind.QUESTION)


async def test_a_refused_action_is_not_recorded(
    limits: LimitService, events: FakeEvents, pending: FakePending
) -> None:
    pending.anonymous[IP] = 5
    with pytest.raises(PendingLimitError):
        await limits.before_thread(ANON, Kind.QUESTION)
    assert events.events == []


async def test_checks_lock_the_ip_first(limits: LimitService, events: FakeEvents) -> None:
    await limits.before_thread(ANON, Kind.QUESTION)
    assert events.locked == [IP]


async def test_no_ip_hash_skips_ip_limits(limits: LimitService, events: FakeEvents) -> None:
    for _ in range(10):
        await limits.before_message(Asker(sub=SUB))
    assert events.events == []


async def test_member_checks_also_lock_the_member(limits: LimitService, events: FakeEvents) -> None:
    await limits.before_thread(Asker(sub=SUB, ip_hash=IP), Kind.QUESTION)
    assert events.locked == [SUB.bytes, IP]
