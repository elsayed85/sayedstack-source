"""PostgreSQL access: one async engine, transactions carried in a context variable, migrations.

Use cases open a transaction (`async with db.transaction():`); every repository call inside it uses the same
connection through `db.connection()`. That is how writes by several repositories commit or roll
back together without the modules knowing about each other.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from contextvars import ContextVar
from importlib.resources import files

from alembic import command
from alembic.config import Config
from sqlalchemy import MetaData, text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine

metadata = MetaData(
    naming_convention={
        "ix": "ix_%(table_name)s_%(column_0_N_name)s",
        "uq": "uq_%(table_name)s_%(column_0_N_name)s",
        "ck": "ck_%(table_name)s_%(constraint_name)s",
        "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
        "pk": "pk_%(table_name)s",
    }
)


class NoTransactionError(RuntimeError):
    """A repository was used outside `Database.transaction()`."""


class Database:
    def __init__(self, url: str, *, pool_size: int = 5) -> None:
        # The app role has a connection limit of 10 (infra provision-app); stay well under it.
        self.engine: AsyncEngine = create_async_engine(
            url,
            pool_size=pool_size,
            max_overflow=2,
            pool_pre_ping=True,
            pool_recycle=1800,
            hide_parameters=True,  # user text and contact details never reach logs
        )
        self._current: ContextVar[AsyncConnection | None] = ContextVar(f"db_conn_{id(self)}", default=None)

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        """Start a transaction, or join the one already open in this context. Commits on success."""
        if self._current.get() is not None:
            yield
            return
        async with self.engine.begin() as conn:
            token = self._current.set(conn)
            try:
                yield
            finally:
                self._current.reset(token)

    def connection(self) -> AsyncConnection:
        conn = self._current.get()
        if conn is None:
            raise NoTransactionError("repository used outside a transaction")
        return conn

    async def ping(self) -> None:
        async with self.engine.connect() as conn:
            await conn.execute(text("SELECT 1"))

    async def dispose(self) -> None:
        await self.engine.dispose()


def alembic_config(url: str) -> Config:
    cfg = Config()
    cfg.set_main_option("script_location", str(files("ask") / "migrations"))
    cfg.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
    return cfg


def run_migrations(url: str, revision: str = "head") -> None:
    command.upgrade(alembic_config(url), revision)
