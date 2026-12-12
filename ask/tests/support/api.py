"""An app wired to the test database, a fake clock and the test token key."""

import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import FastAPI

from ask.bootstrap.app import create_app
from ask.bootstrap.container import Container, Overrides
from ask.platform.db import Database
from ask.threads.adapters.repository import PostgresThreadRepository
from ask.threads.domain.thread import Thread
from tests.support.content import BASE as CONTENT_BASE
from tests.support.content import FakeContent
from tests.support.fakes import FakeClock
from tests.support.settings import make_settings
from tests.support.telegram import FakeTelegram
from tests.support.tokens import INTERNAL, TokenFactory


@dataclass
class Api:
    client: httpx.AsyncClient
    tokens: TokenFactory
    clock: FakeClock
    db: Database
    content: FakeContent
    container: Container
    app: FastAPI
    telegram: FakeTelegram
    asked: int = 0

    def admin(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.tokens.admin()}"}

    def member(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.tokens.member()}"}

    def key(self, key: str) -> dict[str, str]:
        return {"X-Ask-Key": key}

    async def ask(self, headers: dict[str, str] | None = None, **body: Any) -> dict[str, Any]:
        """Create a thread; answers the 201 body ({"thread", "return_key"}). Each call comes from its own
        address unless `headers` sets `X-Real-Ip`, so test data never runs into the abuse limits."""
        payload: dict[str, Any] = {"kind": "question", "body": "How do you keep agents reliable?", **body}
        self.asked += 1
        sent = {"X-Real-Ip": f"10.1.{self.asked // 256}.{self.asked % 256}", **(headers or {})}
        res = await self.client.post("/ask/v1/threads", json=payload, headers=sent)
        assert res.status_code == 201, res.text
        data: dict[str, Any] = res.json()
        return data

    async def owner(self, thread_id: str, action: Callable[[Thread], Thread]) -> Thread:
        """Apply an owner action straight through the repository (the admin API comes later)."""
        repo = PostgresThreadRepository(self.db)
        async with self.db.transaction():
            thread = await repo.get(uuid.UUID(thread_id))
            assert thread is not None
            changed = action(thread)
            await repo.save(changed)
        return changed

    def internal(self, scope: str = "users:delete") -> dict[str, str]:
        token = self.tokens.mint(aud=INTERNAL, scope=scope, sub="service:auth", client_id="auth")
        return {"Authorization": f"Bearer {token}"}


@asynccontextmanager
async def build_api(db: Database, **env: str) -> AsyncIterator[Api]:
    """An app on the test database; `env` adds settings (Telegram, limits)."""
    clock = FakeClock()
    tokens = TokenFactory(clock.now)
    content = FakeContent()
    telegram = FakeTelegram()
    settings = make_settings(
        DATABASE_URL=db.engine.url.render_as_string(hide_password=False), CONTENT_API_URL=CONTENT_BASE, **env
    )
    app = create_app(
        settings,
        Overrides(
            clock=clock,
            jwks_transport=tokens.transport(),
            content_transport=content.transport(),
            telegram_transport=telegram.transport(),
        ),
    )
    async with LifespanManager(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield Api(
                client=client,
                tokens=tokens,
                clock=clock,
                db=db,
                content=content,
                container=app.state.container,
                app=app,
                telegram=telegram,
            )


@pytest.fixture
async def api(db: Database) -> AsyncIterator[Api]:
    async with build_api(db) as built:
        yield built
