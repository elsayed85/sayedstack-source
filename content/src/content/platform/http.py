"""Request ID and access-log middleware (pure ASGI), and the health/readiness router."""

import logging
import re
import time
import uuid
from collections.abc import Awaitable, Callable

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from content.platform.errors import problem_response
from content.platform.logging import current_context, new_context, reset_context

access_log = logging.getLogger("content.access")

_VALID_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,128}$")
# A draft preview's id is the permission to read it (ADR 0018); logs keep the route, never the id.
_PREVIEW_ID = re.compile(r"(/previews/)[^/]+")


def loggable_path(path: str) -> str:
    return _PREVIEW_ID.sub(r"\1{id}", path)


class RequestContextMiddleware:
    """Accepts a well-formed `X-Request-ID` or generates one, echoes it, and logs one line per request.

    The path is logged without its query string and with preview ids replaced, so nothing passed in a URL
    ends up in logs.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        incoming = dict(scope["headers"]).get(b"x-request-id", b"").decode("latin-1")
        request_id = incoming if _VALID_REQUEST_ID.match(incoming) else uuid.uuid7().hex
        token = new_context(request_id=request_id)
        started = time.perf_counter()
        status = 500

        async def send_with_id(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                message.setdefault("headers", [])
                message["headers"].append((b"x-request-id", request_id.encode()))
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            access_log.info(
                "request",
                extra={
                    "context": current_context(),
                    "method": scope["method"],
                    "path": loggable_path(scope["path"]),
                    "status": status,
                    "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                },
            )
            reset_context(token)


ReadinessCheck = Callable[[], Awaitable[None]]


def health_router(ready: ReadinessCheck) -> APIRouter:
    router = APIRouter(tags=["operations"])

    @router.get("/health", summary="Liveness (dependency-free)")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @router.get("/ready", summary="Readiness (database reachable)", response_model=None)
    async def readiness() -> JSONResponse | dict[str, str]:
        try:
            await ready()
        except Exception:
            logging.getLogger("content.ready").warning("readiness check failed", exc_info=True)
            return problem_response(503, "not-ready", "A dependency is unavailable")
        return {"status": "ok"}

    return router
