from datetime import UTC, datetime, timedelta

from ask.platform.db import Database
from ask.threads.adapters.ip_events import PostgresIpEvents

NOW = datetime(2026, 12, 6, 12, 0, tzinfo=UTC)
IP = b"\x01" * 32


async def test_record_and_count_in_a_window(db: Database) -> None:
    events = PostgresIpEvents(db)
    async with db.transaction():
        await events.lock(IP)
        await events.record(IP, "thread", NOW - timedelta(hours=2))
        await events.record(IP, "thread", NOW)
        await events.record(IP, "message", NOW)
        await events.record(b"\x02" * 32, "thread", NOW)
        assert await events.times(IP, "thread", NOW - timedelta(hours=1)) == [NOW]
        assert len(await events.times(IP, "thread", NOW - timedelta(days=1))) == 2


async def test_block_until_and_extend(db: Database) -> None:
    events = PostgresIpEvents(db)
    async with db.transaction():
        assert await events.blocked_until(IP, NOW) is None
        await events.block(IP, NOW + timedelta(days=7))
        await events.block(IP, NOW + timedelta(days=8))
        assert await events.blocked_until(IP, NOW) == NOW + timedelta(days=8)
        assert await events.blocked_until(IP, NOW + timedelta(days=9)) is None


async def test_purge_drops_old_events_and_expired_blocks(db: Database) -> None:
    events = PostgresIpEvents(db)
    async with db.transaction():
        await events.record(IP, "thread", NOW - timedelta(days=8))
        await events.record(IP, "thread", NOW)
        await events.block(IP, NOW - timedelta(seconds=1))
        assert await events.purge(before=NOW - timedelta(days=7), now=NOW) == (1, 1)
        assert len(await events.times(IP, "thread", NOW - timedelta(days=30))) == 1
