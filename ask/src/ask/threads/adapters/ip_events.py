"""Per-address events and blocks in PostgreSQL, keyed by IP hash (never the address)."""

from datetime import datetime

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from ask.platform.db import Database
from ask.threads.adapters.tables import ip_blocks, ip_events
from ask.threads.application.limits import Action


class PostgresIpEvents:
    def __init__(self, db: Database) -> None:
        self._db = db

    async def lock(self, key: bytes) -> None:
        """A transaction-scoped advisory lock on an IP hash (32 bytes) or a member's sub (16 bytes)."""
        lock_id = func.hashtextextended(func.encode(key, "hex"), 0)
        await self._db.connection().execute(select(func.pg_advisory_xact_lock(lock_id)))

    async def times(self, ip_hash: bytes, action: Action, since: datetime) -> list[datetime]:
        stmt = (
            select(ip_events.c.created_at)
            .where(
                ip_events.c.ip_hash == ip_hash, ip_events.c.action == action, ip_events.c.created_at > since
            )
            .order_by(ip_events.c.created_at)
        )
        return list((await self._db.connection().execute(stmt)).scalars())

    async def record(self, ip_hash: bytes, action: Action, now: datetime) -> None:
        await self._db.connection().execute(
            ip_events.insert().values(ip_hash=ip_hash, action=action, created_at=now)
        )

    async def blocked_until(self, ip_hash: bytes, now: datetime) -> datetime | None:
        stmt = select(ip_blocks.c.until).where(ip_blocks.c.ip_hash == ip_hash, ip_blocks.c.until > now)
        until: datetime | None = await self._db.connection().scalar(stmt)
        return until

    async def block(self, ip_hash: bytes, until: datetime) -> None:
        """Blocks the address until `until`; a later block extends an earlier one, never shortens it."""
        stmt = pg_insert(ip_blocks).values(ip_hash=ip_hash, until=until)
        stmt = stmt.on_conflict_do_update(
            index_elements=[ip_blocks.c.ip_hash], set_={"until": func.greatest(ip_blocks.c.until, until)}
        )
        await self._db.connection().execute(stmt)

    async def purge(self, *, before: datetime, now: datetime) -> tuple[int, int]:
        """Retention: drops events older than `before` and blocks that ended: (events, blocks) removed."""
        conn = self._db.connection()
        events = await conn.execute(delete(ip_events).where(ip_events.c.created_at < before))
        blocks = await conn.execute(delete(ip_blocks).where(ip_blocks.c.until <= now))
        return int(events.rowcount or 0), int(blocks.rowcount or 0)
