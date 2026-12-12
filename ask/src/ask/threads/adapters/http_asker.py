"""Routes for askers: start a thread, come back to it (return key or account), write, edit, delete, claim."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request, Response

from ask.platform.api import ASK_SCOPE, PREFIX, Paging
from ask.platform.errors import Problem
from ask.platform.http import client_ip
from ask.platform.ip_hash import IpHasher
from ask.platform.security.dependencies import Authenticator
from ask.platform.security.verifier import Principal
from ask.threads.adapters import schemas as s
from ask.threads.application.asking import AskingService, CreateThread
from ask.threads.application.errors import (
    NotLikeableError,
    PostNotFoundError,
    ThreadNotFoundError,
    UnknownTopicError,
)
from ask.threads.application.ports import Asker, PostLookupUnavailableError
from ask.threads.domain import return_key
from ask.threads.domain.errors import IllegalTransitionError, InvalidThreadError, StreakLimitError
from ask.threads.domain.limits import BlockedError, PendingLimitError, RateLimitedError
from ask.threads.domain.thread import AskerDisplay, Thread

KEY_HEADER = "X-Ask-Key"
KeyHeader = Annotated[
    str | None, Header(alias=KEY_HEADER, max_length=100, description="A return key, for anonymous askers")
]


def display_of(p: Principal) -> AskerDisplay:
    return AskerDisplay(name=p.name or None, login=p.login or None, picture=p.picture)


def key_digest(raw: str | None) -> bytes | None:
    """A malformed key is no key: it can never match, so it is not looked up."""
    return return_key.digest(raw) if raw and return_key.looks_valid(raw) else None


def asker_router(service: AskingService, auth: Authenticator, hasher: IpHasher) -> APIRouter:
    router = APIRouter(prefix=PREFIX, tags=["asking"])
    member = auth.require(ASK_SCOPE)

    async def current_asker(
        request: Request,
        principal: Annotated[Principal | None, Depends(auth.optional(ASK_SCOPE))],
        key: KeyHeader = None,
    ) -> Asker:
        return Asker(
            sub=principal.sub if principal else None,
            display=display_of(principal) if principal else None,
            key_digest=key_digest(key),
            ip_hash=hasher.hash(client_ip(request)),
        )

    async def out(t: Thread) -> s.AskerThreadOut:
        return s.asker_thread(t, await service.topic_refs([t]))

    CurrentAsker = Annotated[Asker, Depends(current_asker)]  # noqa: N806 (a type alias)
    Member = Annotated[Principal, Depends(member)]  # noqa: N806 (a type alias)

    @router.post("/threads", status_code=201, summary="Ask a question or start a conversation")
    async def create(body: s.CreateThreadIn, asker: CurrentAsker) -> s.CreatedOut:
        cmd = CreateThread(
            kind=body.kind,
            body=body.body,
            title=body.title,
            topic_id=body.topic_id,
            post_id=body.post_id,
            follows_id=body.follows_id,
            nickname=body.nickname,
            show_identity=body.show_identity,
            work=body.work.details() if body.work else None,
        )
        created = service.decoy(cmd, asker) if body.website else await service.create(cmd, asker)
        return s.CreatedOut(thread=await out(created.thread), return_key=created.return_key)

    @router.get("/threads/by-key", summary="My thread, by its return key (X-Ask-Key)")
    async def by_key(asker: CurrentAsker) -> s.AskerThreadOut:
        if asker.key_digest is None:
            raise ThreadNotFoundError
        return await out(await service.by_key(asker.key_digest))

    @router.get("/threads/mine", summary="Threads I started while signed in, latest activity first")
    async def mine(principal: Member, page: Paging) -> s.PageOut[s.AskerThreadOut]:
        result = await service.mine(principal.sub, page)
        topics = await service.topic_refs(list(result.items))
        return s.PageOut(
            items=[s.asker_thread(t, topics) for t in result.items], next_cursor=result.next_cursor
        )

    @router.get("/me/alerts", summary="How many of my threads have an answer or reply I have not seen")
    async def alerts(principal: Member) -> s.AlertsOut:
        return s.AlertsOut(unseen=await service.unseen(principal.sub))

    @router.get("/threads/{thread_id}", summary="One of my threads")
    async def get(thread_id: uuid.UUID, asker: CurrentAsker) -> s.AskerThreadOut:
        return await out(await service.for_asker(thread_id, asker))

    @router.put("/threads/{thread_id}", summary="Edit my question while it is pending")
    async def edit(thread_id: uuid.UUID, body: s.EditThreadIn, asker: CurrentAsker) -> s.AskerThreadOut:
        edited = await service.edit_pending(
            thread_id, asker, title=body.title, body=body.body, topic_id=body.topic_id
        )
        return await out(edited)

    @router.post("/threads/{thread_id}/messages", status_code=201, summary="Write in my conversation")
    async def write(thread_id: uuid.UUID, body: s.MessageIn, asker: CurrentAsker) -> s.AskerThreadOut:
        return await out(await service.write(thread_id, asker, body.body))

    @router.delete("/threads/{thread_id}", status_code=204, summary="Delete my thread, in any status")
    async def delete(thread_id: uuid.UUID, asker: CurrentAsker) -> Response:
        await service.delete(thread_id, asker)
        return Response(status_code=204)

    @router.post("/threads/{thread_id}/seen", status_code=204, summary="I have read Sayed's latest reply")
    async def seen(thread_id: uuid.UUID, asker: CurrentAsker) -> Response:
        await service.mark_seen(thread_id, asker)
        return Response(status_code=204)

    @router.post(
        "/threads/{thread_id}/claim",
        summary="Move my anonymous thread to my account (bearer token and X-Ask-Key)",
    )
    async def claim(thread_id: uuid.UUID, principal: Member, key: KeyHeader = None) -> s.AskerThreadOut:
        digest = key_digest(key)
        if digest is None:
            raise ThreadNotFoundError
        claimed = await service.claim(
            thread_id, sub=principal.sub, display=display_of(principal), key_digest=digest
        )
        return await out(claimed)

    return router


THREAD_ERRORS: tuple[type[Exception], ...] = (
    ThreadNotFoundError,
    PostNotFoundError,
    PostLookupUnavailableError,
    IllegalTransitionError,
    StreakLimitError,
    InvalidThreadError,
    RateLimitedError,
    PendingLimitError,
    BlockedError,
    NotLikeableError,
    UnknownTopicError,
)


def thread_problem(exc: Exception) -> Problem:
    match exc:
        case ThreadNotFoundError():
            return Problem(404, "thread-not-found", "No such thread")
        case PostNotFoundError():
            return Problem(422, "post-not-found", "The post is unknown or not published")
        case PostLookupUnavailableError():
            return Problem(
                503, "content-unavailable", "Posts cannot be checked right now", "Try again in a minute."
            )
        case IllegalTransitionError():
            return Problem(409, "illegal-transition", "Not allowed in this status", str(exc))
        case StreakLimitError():
            return Problem(
                429,
                "streak-limit",
                "Wait for a reply",
                "You can write again once Sayed has replied.",
            )
        case InvalidThreadError():
            return Problem(
                422,
                "invalid-thread",
                "The thread is not valid",
                str(exc),
                errors=[{"field": exc.field, "message": exc.message}],
            )
        case RateLimitedError():
            return Problem(
                429,
                "rate-limited",
                "Too many requests",
                "Try again later.",
                headers={"Retry-After": str(exc.retry_after_seconds)},
            )
        case PendingLimitError():
            return Problem(
                429,
                "too-many-pending",
                "Too many questions waiting for review",
                "Ask again once one of your questions has been reviewed.",
            )
        case BlockedError():
            return Problem(403, "blocked", "Asking from this network is blocked for now")
        case NotLikeableError():
            return Problem(409, "not-likeable", "Only answered questions can be liked")
        case UnknownTopicError():
            return Problem(
                422,
                "topic-not-found",
                "No such topic",
                errors=[{"field": "topic_id", "message": "unknown topic"}],
            )
    raise AssertionError(f"unmapped {exc!r}")
