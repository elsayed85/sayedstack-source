import json
import logging

import httpx
import pytest
from fastapi import FastAPI
from pydantic import BaseModel

from content.bootstrap.app import create_app
from content.platform.logging import JsonFormatter
from tests.support.settings import make_settings


class Body(BaseModel):
    name: str


def build_app() -> FastAPI:
    app = create_app(make_settings())

    @app.post("/v1/_echo")
    async def echo(body: Body) -> Body:
        return body

    @app.get("/v1/_boom")
    async def boom() -> None:
        raise RuntimeError("secret detail that must not leak")

    return app


@pytest.fixture
async def client() -> httpx.AsyncClient:
    transport = httpx.ASGITransport(app=build_app(), raise_app_exceptions=False)
    return httpx.AsyncClient(transport=transport, base_url="http://test")


async def test_health_ok(client: httpx.AsyncClient) -> None:
    res = await client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


async def test_unknown_route_is_problem_json(client: httpx.AsyncClient) -> None:
    res = await client.get("/v1/nowhere")
    assert res.status_code == 404
    assert res.headers["content-type"] == "application/problem+json"
    body = res.json()
    assert body["type"] == "https://api.sayedstack.com/problems/not-found"
    assert body["status"] == 404
    assert body["request_id"] == res.headers["x-request-id"]


async def test_validation_error_lists_fields(client: httpx.AsyncClient) -> None:
    res = await client.post("/v1/_echo", json={"name": 3})
    assert res.status_code == 422
    body = res.json()
    assert body["type"].endswith("/problems/validation-error")
    assert body["errors"][0]["loc"] == ["body", "name"]


async def test_unhandled_error_is_generic_500(client: httpx.AsyncClient) -> None:
    res = await client.get("/v1/_boom")
    assert res.status_code == 500
    assert res.json()["type"].endswith("/problems/internal-error")
    assert "secret detail" not in res.text


async def test_request_id_echoed_when_valid(client: httpx.AsyncClient) -> None:
    res = await client.get("/health", headers={"X-Request-ID": "abc-123"})
    assert res.headers["x-request-id"] == "abc-123"


async def test_request_id_generated_when_missing_or_invalid(client: httpx.AsyncClient) -> None:
    generated = (await client.get("/health")).headers["x-request-id"]
    replaced = (await client.get("/health", headers={"X-Request-ID": "bad id\n"})).headers["x-request-id"]
    assert len(generated) == 32
    assert replaced != "bad id\n"
    assert len(replaced) == 32


async def test_access_log_is_json_without_query_string(
    client: httpx.AsyncClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="content.access")
    await client.get("/health?token=leak", headers={"X-Request-ID": "rid-1"})
    records = [r for r in caplog.records if r.name == "content.access"]
    assert records
    line = JsonFormatter().format(records[-1])
    data = json.loads(line)
    assert data["path"] == "/health"
    assert data["request_id"] == "rid-1"
    assert data["status"] == 200
    assert "leak" not in line


async def test_access_log_never_holds_a_preview_id(
    client: httpx.AsyncClient, caplog: pytest.LogCaptureFixture
) -> None:
    """A preview's id is the permission to read the draft (ADR 0018), and logs are shipped off the server."""
    caplog.set_level(logging.INFO, logger="content.access")
    secret = "s3cret-preview-id-0000000000000000000000000"
    await client.get(f"/content/v1/previews/{secret}")
    await client.put(f"/content/v1/admin/previews/{secret}")
    lines = [JsonFormatter().format(r) for r in caplog.records if r.name == "content.access"]
    assert [json.loads(line)["path"] for line in lines[-2:]] == [
        "/content/v1/previews/{id}",
        "/content/v1/admin/previews/{id}",
    ]
    assert not any(secret in line for line in lines)


async def test_cors_allows_dashboard_origin_only(client: httpx.AsyncClient) -> None:
    preflight = {"Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "authorization"}
    ok = await client.options(
        "/v1/_echo", headers={"Origin": "https://dashboard.sayedstack.com", **preflight}
    )
    bad = await client.options("/v1/_echo", headers={"Origin": "https://evil.test", **preflight})
    assert ok.headers["access-control-allow-origin"] == "https://dashboard.sayedstack.com"
    assert "access-control-allow-origin" not in bad.headers
