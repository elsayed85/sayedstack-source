"""The composition root: the only place that knows every module and adapter."""

import asyncio
import contextlib
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from ask.bootstrap import jobs
from ask.bootstrap.container import Container, Overrides
from ask.platform.errors import PROBLEM_RESPONSES, install_error_handlers, install_mapped_errors
from ask.platform.http import RequestContextMiddleware, health_router
from ask.platform.settings import Settings, load_settings

API_DESCRIPTION = """\
Ask Sayed (ADR 0010, 0019): public questions, private conversations and work conversations, optionally about a
blog post on sayedstack.com.

Anyone may ask without an account; an anonymous asker gets a return key once and sends it in the `X-Ask-Key`
header to come back. Members send a bearer access token from https://auth.sayedstack.com (`questions:write`
to ask, `votes:write` to like). Admin endpoints need `ask:admin`. Errors are `application/problem+json`
(RFC 9457).
"""


def create_app(settings: Settings, overrides: Overrides | None = None) -> FastAPI:
    container = Container(settings, overrides or Overrides())

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        flusher = jobs.start(container)
        try:
            yield
        finally:
            flusher.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await flusher
            await container.notifier.flush()
            await container.stop()

    app = FastAPI(
        title="SayedStack Ask API",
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
        allow_headers=["Authorization", "Content-Type", "X-Request-ID", "X-Ask-Key"],
        expose_headers=["X-Request-ID", "Retry-After"],
        max_age=600,
    )
    app.add_middleware(RequestContextMiddleware)
    app.include_router(health_router(container.check_ready))
    for router in container.routers():
        app.include_router(router)
    return app


def openapi_document() -> dict[str, Any]:
    """The API contract. It does not depend on configuration, so placeholder settings build it."""
    settings = load_settings(
        {
            "ENVIRONMENT": "development",
            "DATABASE_URL": "postgresql://x@localhost/x",
            "IP_HASH_KEY": "placeholder-key-placeholder-key-placeholder",
        }
    )
    return create_app(settings).openapi()
