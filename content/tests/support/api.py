"""An app wired to the test database, a fake clock and the test token key."""

from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any

import httpx
import pytest
from asgi_lifespan import LifespanManager

from content.bootstrap.app import create_app
from content.bootstrap.container import Overrides
from content.platform.db import Database
from tests.support.fakes import FakeClock
from tests.support.settings import make_settings
from tests.support.tokens import TokenFactory


@dataclass
class Api:
    client: httpx.AsyncClient
    tokens: TokenFactory
    clock: FakeClock
    db: Database

    def admin(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.tokens.admin()}"}

    def member(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.tokens.member()}"}

    async def create_topic(self, slug: str = "ai-agents", name: str = "AI agents") -> str:
        res = await self.client.post(
            "/content/v1/admin/topics",
            json={"slug": slug, "translations": {"en": {"name": name}}},
            headers=self.admin(),
        )
        assert res.status_code == 201, res.text
        return str(res.json()["id"])

    async def create_post(self, **fields: Any) -> dict[str, Any]:
        res = await self.client.post("/content/v1/admin/posts", json=fields, headers=self.admin())
        assert res.status_code == 201, res.text
        data: dict[str, Any] = res.json()
        return data

    async def publish(self, post_id: str, **body: Any) -> httpx.Response:
        return await self.client.post(
            f"/content/v1/admin/posts/{post_id}/publish", json=body or None, headers=self.admin()
        )


@pytest.fixture
async def api(db: Database, tmp_path: Any) -> AsyncIterator[Api]:
    clock = FakeClock()
    tokens = TokenFactory(clock.now)
    settings = make_settings(
        DATABASE_URL=db.engine.url.render_as_string(hide_password=False), MEDIA_LOCAL_DIR=str(tmp_path)
    )
    app = create_app(settings, Overrides(clock=clock, jwks_transport=tokens.transport()))
    async with LifespanManager(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield Api(client=client, tokens=tokens, clock=clock, db=db)
