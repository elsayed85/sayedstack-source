"""Topic routes: public list, admin management."""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Response

from ask.platform.api import ADMIN_SCOPE, PREFIX
from ask.platform.errors import Problem
from ask.platform.security.dependencies import Authenticator
from ask.topics.adapters import schemas as s
from ask.topics.application.ports import TopicInUseError, TopicSlugTakenError
from ask.topics.application.service import TopicNotFoundError, TopicService
from ask.topics.domain.topic import InvalidTopicError

Lang = Literal["en", "de", "ar"]


def topics_router(service: TopicService, auth: Authenticator) -> APIRouter:
    router = APIRouter(prefix=PREFIX)
    admin = [Depends(auth.require(ADMIN_SCOPE))]

    @router.get("/topics", tags=["public"], summary="Topics with their answered-question counts")
    async def public(lang: Lang = "en") -> list[s.PublicTopicOut]:
        return [s.public_topic(c, lang) for c in await service.counted()]

    @router.get("/admin/topics", tags=["admin"], dependencies=admin, summary="All topics, every language")
    async def listed() -> list[s.AdminTopicOut]:
        return [s.admin_topic(c.topic, c.question_count) for c in await service.counted()]

    @router.post("/admin/topics", tags=["admin"], dependencies=admin, status_code=201, summary="Add a topic")
    async def create(body: s.TopicIn) -> s.AdminTopicOut:
        return s.admin_topic(await service.create(slug=body.slug, translations=body.domain()))

    @router.put("/admin/topics/{topic_id}", tags=["admin"], dependencies=admin, summary="Change a topic")
    async def update(topic_id: uuid.UUID, body: s.TopicIn) -> s.AdminTopicOut:
        return s.admin_topic(await service.update(topic_id, slug=body.slug, translations=body.domain()))

    @router.delete(
        "/admin/topics/{topic_id}",
        tags=["admin"],
        dependencies=admin,
        status_code=204,
        summary="Delete a topic",
    )
    async def delete(topic_id: uuid.UUID) -> Response:
        await service.delete(topic_id)
        return Response(status_code=204)

    return router


TOPIC_ERRORS: tuple[type[Exception], ...] = (
    TopicNotFoundError,
    TopicSlugTakenError,
    TopicInUseError,
    InvalidTopicError,
)


def topic_problem(exc: Exception) -> Problem:
    match exc:
        case TopicNotFoundError():
            return Problem(404, "topic-not-found", "No such topic")
        case TopicSlugTakenError():
            return Problem(409, "topic-slug-taken", "Another topic has this slug")
        case TopicInUseError():
            return Problem(409, "topic-in-use", "Threads use this topic", "Move them to another topic first.")
        case InvalidTopicError():
            return Problem(
                422,
                "invalid-topic",
                "The topic is not valid",
                str(exc),
                errors=[{"field": exc.field, "message": exc.message}],
            )
    raise AssertionError(f"unmapped {exc!r}")
