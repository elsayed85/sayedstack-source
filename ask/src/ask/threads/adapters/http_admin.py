"""Sayed's inbox routes (ask:admin)."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response

from ask.platform.api import ADMIN_SCOPE, PREFIX, Paging
from ask.platform.security.dependencies import Authenticator
from ask.platform.text import Text
from ask.threads.adapters import schemas as s
from ask.threads.application.admin import InboxService, InboxThread
from ask.threads.application.ports import InboxQuery
from ask.threads.domain.thread import Status

StatusFilter = Literal[
    "waiting", "pending", "open", "answered", "declined", "awaiting_owner", "awaiting_asker", "closed"
]


def out(v: InboxThread) -> s.AdminThreadOut:
    return s.admin_thread(v.thread, v.follows, v.topics)


def admin_router(service: InboxService, auth: Authenticator) -> APIRouter:
    router = APIRouter(
        prefix=f"{PREFIX}/admin", tags=["admin"], dependencies=[Depends(auth.require(ADMIN_SCOPE))]
    )

    @router.get("/threads", summary="The inbox: one tab, filtered and sorted")
    async def inbox(
        page: Paging,
        tab: Literal["work", "conversations", "questions"] = "questions",
        status: StatusFilter | None = None,
        post_id: uuid.UUID | None = None,
        about: Literal["post", "general"] | None = None,
        topic_id: uuid.UUID | None = None,
        q: Annotated[
            Text | None, Query(max_length=200, description="Words in the title or any message")
        ] = None,
        sort: Literal["activity", "age", "likes"] = "activity",
    ) -> s.PageOut[s.AdminThreadSummaryOut]:
        query = InboxQuery(
            tab=tab,
            status="waiting" if status == "waiting" else (Status(status) if status else None),
            post_id=post_id,
            about=about,
            topic_id=topic_id,
            q=q.strip() if q and q.strip() else None,
            sort=sort,
        )
        result = await service.list(query, page)
        return s.PageOut(
            items=[s.admin_summary(t, result.topics) for t in result.items], next_cursor=result.next_cursor
        )

    @router.get("/counts", summary="Threads waiting for Sayed, per tab (the nav badge)")
    async def counts() -> s.InboxCountsOut:
        c = await service.counts()
        return s.InboxCountsOut(work=c.work, conversations=c.conversations, questions=c.questions)

    @router.get("/threads/{thread_id}", summary="One thread, every message")
    async def get(thread_id: uuid.UUID) -> s.AdminThreadOut:
        return out(await service.get(thread_id))

    @router.delete(
        "/threads/{thread_id}", status_code=204, summary="Delete any thread without blocking its asker"
    )
    async def delete(thread_id: uuid.UUID) -> Response:
        await service.delete(thread_id)
        return Response(status_code=204)

    @router.post("/threads/{thread_id}/accept", summary="Accept a pending question (it shows as open)")
    async def accept(thread_id: uuid.UUID) -> s.AdminThreadOut:
        return out(await service.accept(thread_id))

    @router.post("/threads/{thread_id}/decline", summary="Decline a question (it never shows)")
    async def decline(thread_id: uuid.UUID) -> s.AdminThreadOut:
        return out(await service.decline(thread_id))

    @router.post("/threads/{thread_id}/close", summary="Close a conversation (the asker can reopen it)")
    async def close(thread_id: uuid.UUID) -> s.AdminThreadOut:
        return out(await service.close(thread_id))

    @router.post(
        "/threads/{thread_id}/spam", status_code=204, summary="Delete as spam; block the address 7 days"
    )
    async def spam(thread_id: uuid.UUID) -> Response:
        await service.spam(thread_id)
        return Response(status_code=204)

    @router.post("/threads/{thread_id}/answer", summary="Answer a question; it goes public at once")
    async def answer(thread_id: uuid.UUID, body: s.BodyIn) -> s.AdminThreadOut:
        return out(await service.answer(thread_id, body.body))

    @router.put("/threads/{thread_id}/answer", summary="Edit the answer")
    async def edit_answer(thread_id: uuid.UUID, body: s.BodyIn) -> s.AdminThreadOut:
        return out(await service.edit_answer(thread_id, body.body))

    @router.post("/threads/{thread_id}/messages", summary="Reply in a conversation")
    async def reply(thread_id: uuid.UUID, body: s.BodyIn) -> s.AdminThreadOut:
        return out(await service.reply(thread_id, body.body))

    @router.put("/threads/{thread_id}/topic", summary="Set or clear the topic")
    async def topic(thread_id: uuid.UUID, body: s.TopicAssignIn) -> s.AdminThreadOut:
        return out(await service.assign_topic(thread_id, body.topic_id))

    @router.put("/threads/{thread_id}/post", summary="Point at another post (checked with Content) or detach")
    async def post(thread_id: uuid.UUID, body: s.PostMoveIn) -> s.AdminThreadOut:
        return out(await service.move(thread_id, body.post_id))

    return router
