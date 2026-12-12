"""Shared fixtures. Tests using `database_url` are marked `integration` automatically (they need Docker)."""

import os
from collections.abc import AsyncIterator, Iterator
from pathlib import Path

import pytest
from sqlalchemy import text
from testcontainers.community.postgres import PostgresContainer

from content.bootstrap.schema import metadata
from content.platform.db import Database, run_migrations

pytest_plugins = ["tests.support.api"]

_COLIMA_SOCKET = Path.home() / ".colima" / "default" / "docker.sock"
if "DOCKER_HOST" not in os.environ and _COLIMA_SOCKET.exists():
    # Local development on macOS with Colima. CI uses the default socket.
    os.environ["DOCKER_HOST"] = f"unix://{_COLIMA_SOCKET}"
    os.environ.setdefault("TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE", "/var/run/docker.sock")


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    for item in items:
        if "database_url" in getattr(item, "fixturenames", ()):
            item.add_marker(pytest.mark.integration)


@pytest.fixture(scope="session")
def database_url() -> Iterator[str]:
    """One PostgreSQL 17 container per test session, migrated once."""
    with PostgresContainer("postgres:17-alpine", driver=None) as pg:
        url = pg.get_connection_url().replace("postgresql://", "postgresql+asyncpg://", 1)
        run_migrations(url)
        yield url


@pytest.fixture
async def db(database_url: str) -> AsyncIterator[Database]:
    database = Database(database_url, pool_size=2)
    try:
        yield database
    finally:
        async with database.engine.begin() as conn:
            names = ", ".join(t.name for t in metadata.sorted_tables)
            await conn.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))
        await database.dispose()
