"""Admin routes for uploading and listing media, and media error → problem mapping."""

import uuid
from collections.abc import AsyncGenerator, Callable
from datetime import datetime
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.datastructures import UploadFile as StarletteUploadFile
from starlette.formparsers import MultiPartException, MultiPartParser
from starlette.responses import Response as StarletteResponse

from content.media.application.service import MediaService
from content.media.domain.errors import (
    CorruptImageError,
    TooLargeError,
    UnsafeSvgError,
    UnsupportedMediaError,
)
from content.media.domain.media import Media
from content.platform.api import ADMIN_SCOPE, PREFIX, Paging
from content.platform.errors import Problem
from content.platform.security.verifier import Principal

MULTIPART_OVERHEAD = 64 * 1024


class MediaOut(BaseModel):
    id: uuid.UUID
    url: str
    content_type: str
    size_bytes: int
    width: int | None
    height: int | None
    original_filename: str
    created_at: datetime


class MediaPageOut(BaseModel):
    items: list[MediaOut]
    next_cursor: str | None


def media_out(m: Media) -> MediaOut:
    return MediaOut(
        id=m.id,
        url=m.url,
        content_type=m.content_type,
        size_bytes=m.size_bytes,
        width=m.width,
        height=m.height,
        original_filename=m.original_filename,
        created_at=m.created_at,
    )


def admin_router(service: MediaService, require: Callable[[str], Callable[..., Any]]) -> APIRouter:
    require_admin = require(ADMIN_SCOPE)
    Admin = Annotated[Principal, Depends(require_admin)]  # noqa: N806 (a type alias)
    router = APIRouter(prefix=f"{PREFIX}/admin/media", tags=["admin"], dependencies=[Depends(require_admin)])

    @router.post(
        "",
        status_code=201,
        summary="Upload a PNG, JPEG, WebP or SVG image; the same bytes again answer 200",
        responses={200: {"model": MediaOut, "description": "Already stored"}},
        openapi_extra={"requestBody": UPLOAD_REQUEST_BODY},
    )
    async def upload(principal: Admin, request: Request, response: Response) -> MediaOut:
        # The body is read here, not by a FastAPI form parameter: FastAPI parses forms before it runs
        # dependencies, which would spool an anonymous caller's upload before the token is checked.
        filename, data = await read_upload(request, service.max_bytes)
        result = await service.upload(principal.sub, filename, data)
        if not result.created:
            response.status_code = 200
        return media_out(result.media)

    @router.get("", summary="Uploaded media, newest first")
    async def list_media(page: Paging) -> MediaPageOut:
        result = await service.list(page)
        return MediaPageOut(items=[media_out(m) for m in result.items], next_cursor=result.next_cursor)

    return router


class _LocalFiles(StaticFiles):
    """Serves uploaded files without letting a browser treat them as pages (SVG included)."""

    def file_response(self, *args: Any, **kwargs: Any) -> StarletteResponse:
        response = super().file_response(*args, **kwargs)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox"
        return response


def local_files(directory: Path) -> StaticFiles:
    """Development only (production stores media in R2): serves MEDIA_LOCAL_DIR."""
    directory.mkdir(parents=True, exist_ok=True)
    return _LocalFiles(directory=directory)


UPLOAD_REQUEST_BODY = {
    "required": True,
    "content": {
        "multipart/form-data": {
            "schema": {
                "type": "object",
                "required": ["file"],
                "properties": {"file": {"type": "string", "format": "binary"}},
            }
        }
    },
}


def _missing_file(msg: str) -> RequestValidationError:
    return RequestValidationError([{"loc": ("body", "file"), "msg": msg, "type": "missing"}])


async def read_upload(request: Request, max_bytes: int) -> tuple[str, bytes]:
    """The `file` part of a multipart body, refusing bodies over the limit while reading them (a missing or
    false Content-Length does not get past it)."""
    if not request.headers.get("content-type", "").startswith("multipart/form-data"):
        raise _missing_file("Send multipart/form-data with a file field")
    limit = max_bytes + MULTIPART_OVERHEAD
    length = request.headers.get("content-length", "")
    if length.isdigit() and int(length) > limit:
        raise TooLargeError(max_bytes)

    async def limited() -> AsyncGenerator[bytes]:
        total = 0
        async for chunk in request.stream():
            total += len(chunk)
            if total > limit:
                raise TooLargeError(max_bytes)
            yield chunk

    try:
        form = await MultiPartParser(request.headers, limited(), max_files=1, max_fields=1).parse()
    except MultiPartException as exc:
        raise _missing_file(f"The multipart body could not be read: {exc.message}") from exc
    try:
        file = form.get("file")
        if not isinstance(file, StarletteUploadFile):
            raise _missing_file("Field required")
        return file.filename or "upload", await file.read(max_bytes + 1)
    finally:
        await form.close()


def to_problem(exc: Exception) -> Problem:
    match exc:
        case TooLargeError():
            return Problem(
                413, "too-large", "The file is too large", detail=str(exc), max_bytes=exc.max_bytes
            )
        case UnsupportedMediaError():
            return Problem(415, "unsupported-media-type", "Unsupported file type", detail=str(exc))
        case CorruptImageError():
            return Problem(422, "corrupt-image", "The image could not be read", detail=str(exc))
        case UnsafeSvgError():
            return Problem(422, "unsafe-svg", "The SVG is not allowed", detail=str(exc))
    raise exc


HANDLED_ERRORS: tuple[type[Exception], ...] = (
    TooLargeError,
    UnsupportedMediaError,
    CorruptImageError,
    UnsafeSvgError,
)
