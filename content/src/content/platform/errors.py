"""RFC 9457 problem details: one exception type for expected errors, handlers for the rest."""

import logging
from collections.abc import Callable, Mapping
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict
from starlette.exceptions import HTTPException as StarletteHTTPException

from content.platform.logging import current_context
from content.platform.pagination import InvalidCursorError

PROBLEM_BASE = "https://api.sayedstack.com/problems/"
PROBLEM_MEDIA_TYPE = "application/problem+json"

log = logging.getLogger("content.errors")


class ProblemDocument(BaseModel):
    """The shape of every error response (documented in OpenAPI)."""

    model_config = ConfigDict(extra="allow")

    type: str
    title: str
    status: int
    detail: str | None = None
    request_id: str | None = None


class Problem(Exception):  # noqa: N818 (it is the RFC's name)
    """An expected error with a stable `type` slug."""

    def __init__(
        self,
        status: int,
        slug: str,
        title: str,
        detail: str | None = None,
        headers: Mapping[str, str] | None = None,
        **extra: Any,
    ) -> None:
        super().__init__(f"{status} {slug}: {detail or title}")
        self.status = status
        self.slug = slug
        self.title = title
        self.detail = detail
        self.headers = dict(headers or {})
        self.extra = extra


def problem_response(
    status: int,
    slug: str,
    title: str,
    detail: str | None = None,
    headers: Mapping[str, str] | None = None,
    **extra: Any,
) -> JSONResponse:
    body: dict[str, Any] = {"type": PROBLEM_BASE + slug, "title": title, "status": status}
    if detail:
        body["detail"] = detail
    body.update(extra)
    body["request_id"] = current_context().get("request_id")
    return JSONResponse(body, status_code=status, headers=dict(headers or {}), media_type=PROBLEM_MEDIA_TYPE)


_SLUGS = {
    404: "not-found",
    405: "method-not-allowed",
    413: "payload-too-large",
    415: "unsupported-media-type",
}


def install_error_handlers(app: FastAPI) -> None:
    async def on_problem(_: Request, exc: Exception) -> JSONResponse:
        assert isinstance(exc, Problem)
        return problem_response(exc.status, exc.slug, exc.title, exc.detail, exc.headers, **exc.extra)

    async def on_validation(_: Request, exc: Exception) -> JSONResponse:
        assert isinstance(exc, RequestValidationError)
        errors = [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
        return problem_response(422, "validation-error", "The request is not valid", errors=errors)

    async def on_http(_: Request, exc: Exception) -> JSONResponse:
        assert isinstance(exc, StarletteHTTPException)
        title = HTTPStatus(exc.status_code).phrase
        slug = _SLUGS.get(exc.status_code, title.lower().replace(" ", "-"))
        return problem_response(exc.status_code, slug, title, headers=exc.headers)

    async def on_unhandled(_: Request, exc: Exception) -> JSONResponse:
        log.exception("unhandled error", exc_info=exc)
        return problem_response(500, "internal-error", "Internal server error")

    async def on_invalid_cursor(_: Request, __: Exception) -> JSONResponse:
        return problem_response(
            400, "invalid-cursor", "The cursor is not valid", "Start again without a cursor."
        )

    app.add_exception_handler(Problem, on_problem)
    app.add_exception_handler(InvalidCursorError, on_invalid_cursor)
    app.add_exception_handler(RequestValidationError, on_validation)
    app.add_exception_handler(StarletteHTTPException, on_http)
    app.add_exception_handler(Exception, on_unhandled)


def install_mapped_errors(
    app: FastAPI, types: tuple[type[Exception], ...], mapper: Callable[[Exception], Problem]
) -> None:
    """Lets a module translate its own exceptions into problems without importing FastAPI in its domain."""

    async def handler(_: Request, exc: Exception) -> JSONResponse:
        p = mapper(exc)
        return problem_response(p.status, p.slug, p.title, p.detail, p.headers, **p.extra)

    for exc_type in types:
        app.add_exception_handler(exc_type, handler)


PROBLEM_RESPONSES: dict[int | str, dict[str, Any]] = {
    "4XX": {"model": ProblemDocument, "content": {PROBLEM_MEDIA_TYPE: {}}, "description": "Problem details"},
}
