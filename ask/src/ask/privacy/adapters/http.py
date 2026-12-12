"""Internal routes Auth calls (internal audience only)."""

import uuid
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel

from ask.platform.api import INTERNAL_PREFIX
from ask.platform.security.dependencies import Authenticator
from ask.platform.text import InputModel
from ask.privacy.application.service import PrivacyService


class DeletionIn(InputModel):
    sub: uuid.UUID


class LikeOut(BaseModel):
    question_id: uuid.UUID
    created_at: datetime


class ExportOut(BaseModel):
    threads: list[dict[str, Any]]
    likes: list[LikeOut]


def privacy_router(service: PrivacyService, internal: Authenticator) -> APIRouter:
    router = APIRouter(prefix=INTERNAL_PREFIX, tags=["internal"])

    @router.post(
        "/user-deletions",
        status_code=204,
        dependencies=[Depends(internal.require("users:delete"))],
        summary="Delete everything Ask holds for a member (idempotent)",
    )
    async def delete(body: DeletionIn) -> Response:
        await service.delete_member(body.sub)
        return Response(status_code=204)

    @router.get(
        "/users/{sub}/export",
        dependencies=[Depends(internal.require("users:export"))],
        summary="A member's threads and likes",
    )
    async def export(sub: uuid.UUID) -> ExportOut:
        data = await service.export_member(sub)
        return ExportOut(
            threads=data.threads,
            likes=[LikeOut(question_id=x.question_id, created_at=x.created_at) for x in data.likes],
        )

    return router
