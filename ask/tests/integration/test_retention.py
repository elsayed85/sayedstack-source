from datetime import timedelta

from sqlalchemy import text

from ask.bootstrap.bridges import RETENTION_LOCK, RetentionStoreForPrivacy
from ask.platform.db import Database
from ask.privacy.application.retention import RetentionService
from ask.threads.adapters.ip_events import PostgresIpEvents
from ask.threads.adapters.repository import PostgresThreadRepository
from tests.support.fakes import FakeClock
from tests.unit.threads.factories import MEMBER, T0, conversation, question

IP = b"\x01" * 32


def service(db: Database, clock: FakeClock) -> RetentionService:
    store = RetentionStoreForPrivacy(db, PostgresThreadRepository(db), PostgresIpEvents(db))
    return RetentionService(db, store, clock)


async def seed(db: Database) -> None:
    repo = PostgresThreadRepository(db)
    async with db.transaction():
        await repo.add(question(), return_key_digest=None, ip_hash=IP)
        await repo.add(conversation(), return_key_digest=b"k" * 32, ip_hash=IP)
        await repo.add(conversation(asker_sub=MEMBER), return_key_digest=None, ip_hash=IP)
        await PostgresIpEvents(db).record(IP, "thread", T0)


async def count(db: Database, sql: str) -> int:
    async with db.transaction():
        return int((await db.connection().execute(text(sql))).scalar_one())


async def test_retention_clears_ip_hashes_after_7_days(db: Database) -> None:
    await seed(db)
    clock = FakeClock()
    clock.advance(days=6)
    assert (await service(db, clock).run()).ip_hashes_cleared == 0
    clock.advance(days=2)
    report = await service(db, clock).run()
    assert (report.ip_hashes_cleared, report.ip_events_deleted) == (3, 1)
    assert await count(db, "select count(*) from threads where ip_hash is not null") == 0


async def test_retention_deletes_idle_anonymous_conversations_after_12_months_not_member_ones(
    db: Database,
) -> None:
    await seed(db)
    clock = FakeClock()
    clock.advance(days=366)
    report = await service(db, clock).run()
    assert report.conversations_deleted == 1
    assert await count(db, "select count(*) from threads where kind = 'conversation'") == 1
    assert await count(db, "select count(*) from threads where kind = 'question'") == 1


async def test_retention_skips_when_lock_held(db: Database) -> None:
    await seed(db)
    clock = FakeClock()
    clock.advance(days=400)
    async with db.engine.connect() as other:
        await other.execute(text(f"select pg_advisory_lock({RETENTION_LOCK})"))
        report = await service(db, clock).run()
        await other.execute(text(f"select pg_advisory_unlock({RETENTION_LOCK})"))
    assert report == type(report)(0, 0, 0, 0)
    assert await count(db, "select count(*) from threads") == 3
    _ = timedelta
