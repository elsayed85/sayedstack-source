"""Public routes: answered questions for the Ask site and blog post pages, and members' likes."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from ask.platform.api import LIKE_SCOPE, PREFIX, Paging
from ask.platform.security.dependencies import Authenticator
from ask.platform.security.verifier import Principal
from ask.platform.text import Text
from ask.threads.adapters import schemas as s
from ask.threads.application.ports import PublicQuery
from ask.threads.application.reading import ReadingService
from ask.threads.domain.thread import Status

Lang = Literal["en", "de", "ar"]
MAX_POST_IDS = 10
MAX_LIKE_IDS = 100
STATUSES: dict[str, tuple[Status, ...]] = {
    "answered": (Status.ANSWERED,),
    "open": (Status.OPEN,),
    "public": (Status.OPEN, Status.ANSWERED),
}


def public_router(service: ReadingService, auth: Authenticator) -> APIRouter:
    router = APIRouter(prefix=PREFIX, tags=["public"])
    Liker = Annotated[Principal, Depends(auth.require(LIKE_SCOPE))]  # noqa: N806 (a type alias)

    @router.get("/questions", summary="Public questions, newest or most liked first")
    async def questions(
        page: Paging,
        post_id: Annotated[
            list[uuid.UUID],
            Query(
                max_length=MAX_POST_IDS,
                description="Only questions about these posts (a post's translations, up to 10 ids)",
            ),
        ] = [],  # noqa: B006 (FastAPI copies defaults)
        status: Literal["answered", "open", "public"] = "answered",
        sort: Literal["newest", "likes"] = "newest",
        topic: Annotated[Text | None, Query(max_length=60, description="Topic slug")] = None,
        lang: Lang = "en",
    ) -> s.PublicPageOut:
        query = PublicQuery(statuses=STATUSES[status], post_ids=tuple(post_id), sort=sort)
        result = await service.questions(query, page, topic_slug=topic, lang=lang)
        return s.PublicPageOut(
            items=[
                s.public_question(t, result.topics, result.follow_up_counts.get(t.id, 0))
                for t in result.items
            ],
            next_cursor=result.next_cursor,
            total=result.total,
        )

    @router.get("/questions/{thread_id}", summary="A public question with its follow-ups")
    async def question(thread_id: uuid.UUID, lang: Lang = "en") -> s.PublicQuestionDetailOut:
        d = await service.question(thread_id, lang=lang)
        main = s.public_question(d.thread, d.topics, d.follow_up_counts.get(d.thread.id, 0))
        follow_ups = [s.public_question(t, d.topics, d.follow_up_counts.get(t.id, 0)) for t in d.follow_ups]
        return s.PublicQuestionDetailOut(**main.model_dump(), follow_ups=follow_ups)

    @router.put("/questions/{thread_id}/like", summary="Like an answered question (idempotent)")
    async def like(thread_id: uuid.UUID, principal: Liker) -> s.LikeOut:
        state = await service.like(thread_id, principal.sub)
        return s.LikeOut(liked=state.liked, like_count=state.like_count)

    @router.delete("/questions/{thread_id}/like", summary="Take my like back (idempotent)")
    async def unlike(thread_id: uuid.UUID, principal: Liker) -> s.LikeOut:
        state = await service.unlike(thread_id, principal.sub)
        return s.LikeOut(liked=state.liked, like_count=state.like_count)

    @router.get("/me/likes", summary="Which of these questions I like")
    async def my_likes(
        principal: Liker,
        question_id: Annotated[list[uuid.UUID], Query(max_length=MAX_LIKE_IDS)] = [],  # noqa: B006
    ) -> s.MyLikesOut:
        return s.MyLikesOut(liked=await service.liked(principal.sub, question_id))

    return router
