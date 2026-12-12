"""The composition root: the only place that knows every module and adapter."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from content.bootstrap.container import Container, Overrides
from content.media.adapters import http as media_http
from content.platform.errors import PROBLEM_RESPONSES, install_error_handlers, install_mapped_errors
from content.platform.http import RequestContextMiddleware, health_router
from content.platform.settings import Settings, load_settings

LOCAL_MEDIA_PATH = "/_media"  # set MEDIA_PUBLIC_BASE_URL to http://<host>LOCAL_MEDIA_PATH in development

API_DESCRIPTION = """\
Posts (articles, notes, snippets, talks, links), topics, series and media for sayedstack.com.

Public endpoints need no token. Admin endpoints need a bearer access token from
https://auth.sayedstack.com with the `content:admin` scope. Errors are `application/problem+json` (RFC 9457).
"""


def create_app(settings: Settings, overrides: Overrides | None = None) -> FastAPI:
    container = Container(settings, overrides or Overrides())

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            await container.stop()

    app = FastAPI(
        title="SayedStack Content API",
        version="1.0.0",
        description=API_DESCRIPTION,
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
        responses=PROBLEM_RESPONSES,
    )
    app.state.container = container
    install_error_handlers(app)
    for types, mapper in container.error_mappers():
        install_mapped_errors(app, types, mapper)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_allowed_origins,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
        max_age=600,
    )
    app.add_middleware(RequestContextMiddleware)
    app.include_router(health_router(container.check_ready))
    for router in container.routers():
        app.include_router(router)
    if settings.media_storage == "local":  # settings refuse local storage in production
        app.mount(
            LOCAL_MEDIA_PATH, media_http.local_files(Path(settings.media_local_dir)), name="local-media"
        )
    return app


def openapi_document() -> dict[str, Any]:
    """The API contract. It does not depend on configuration, so placeholder settings build it."""
    settings = load_settings(
        {"ENVIRONMENT": "development", "DATABASE_URL": "postgresql://x@localhost/x", "MEDIA_STORAGE": "local"}
    )
    return create_app(settings).openapi()
