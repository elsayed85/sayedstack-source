import httpx

from content.bootstrap.app import create_app
from tests.support.settings import make_settings


async def test_ready_ok(database_url: str) -> None:
    app = create_app(make_settings(DATABASE_URL=database_url))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        res = await client.get("/ready")
    assert res.status_code == 200


async def test_ready_503_when_database_unreachable() -> None:
    app = create_app(make_settings(DATABASE_URL="postgresql://u:p@127.0.0.1:1/none"))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        res = await client.get("/ready")
    assert res.status_code == 503
    assert res.json()["type"].endswith("/problems/not-ready")
