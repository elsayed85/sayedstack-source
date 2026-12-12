"""Request ID and access-log middleware (pure ASGI), and the health/readiness router."""

import ipaddress
import logging
import re
import time
import uuid
from collections.abc import Awaitable, Callable

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from ask.platform.errors import problem_response
from ask.platform.logging import current_context, new_context, reset_context

access_log = logging.getLogger("ask.access")

_VALID_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,128}$")


def client_ip(request: Request) -> str:
    """The caller's address: `X-Real-Ip` as Traefik sets it, else the socket peer. Used only for abuse limits,
    and only as a keyed hash (ADR 0019)."""
    header = request.headers.get("x-real-ip", "").strip()
    try:
        return str(ipaddress.ip_address(header))
    except ValueError:
        return request.client.host if request.client else "0.0.0.0"  # noqa: S104 (a value, not a bind)


class RequestContextMiddleware:
    """Accepts a well-formed `X-Request-ID` or generates one, echoes it, and logs one line per request.

    The path is logged without its query string, so nothing passed in a URL ends up in logs. Return keys
    travel in a header (`X-Ask-Key`), which is never logged.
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
                    "path": scope["path"],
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
            logging.getLogger("ask.ready").warning("readiness check failed", exc_info=True)
            return problem_response(503, "not-ready", "A dependency is unavailable")
        return {"status": "ok"}

    return router
