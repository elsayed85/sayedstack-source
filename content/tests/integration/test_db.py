from collections.abc import AsyncIterator

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Connection, text

from content.bootstrap.schema import metadata
from content.platform.db import Database, NoTransactionError


async def test_migrations_match_metadata(db: Database) -> None:
    def diff(conn: Connection) -> list[object]:
        return list(compare_metadata(MigrationContext.configure(conn), metadata))

    async with db.engine.connect() as conn:
        assert await conn.run_sync(diff) == []


@pytest.fixture
async def probe(db: Database) -> AsyncIterator[None]:
    """A throwaway table, so these tests do not depend on any service table."""
    async with db.engine.begin() as conn:
        await conn.execute(text("CREATE TABLE tx_probe (n int)"))
    yield
    async with db.engine.begin() as conn:
        await conn.execute(text("DROP TABLE tx_probe"))


@pytest.mark.usefixtures("probe")
async def test_transaction_commits(db: Database) -> None:
    async with db.transaction():
        await db.connection().execute(text("INSERT INTO tx_probe VALUES (1)"))
    async with db.transaction():
        count = (await db.connection().execute(text("SELECT count(*) FROM tx_probe"))).scalar_one()
    assert count == 1


@pytest.mark.usefixtures("probe")
async def test_transaction_rolls_back_on_error(db: Database) -> None:
    with pytest.raises(RuntimeError):
        async with db.transaction():
            await db.connection().execute(text("INSERT INTO tx_probe VALUES (1)"))
            raise RuntimeError("boom")
    async with db.transaction():
        count = (await db.connection().execute(text("SELECT count(*) FROM tx_probe"))).scalar_one()
    assert count == 0


async def test_nested_transaction_joins_the_outer_one(db: Database) -> None:
    async with db.transaction():
        outer = db.connection()
        async with db.transaction():
            assert db.connection() is outer


def test_connection_outside_transaction_fails() -> None:
    database = Database("postgresql+asyncpg://x@127.0.0.1:1/x")
    with pytest.raises(NoTransactionError):
        database.connection()
