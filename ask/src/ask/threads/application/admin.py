"""Sayed's inbox (ADR 0019): list and count what waits, read a thread, answer, reply, decide, move."""

import logging
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from ask.platform.clock import Clock
from ask.platform.pagination import PageRequest
from ask.threads.application.errors import PostNotFoundError, ThreadNotFoundError, UnknownTopicError
from ask.threads.application.ports import (
    InboxCounts,
    InboxQuery,
    PostLookup,
    PostLookupUnavailableError,
    ThreadRepository,
    TopicDirectory,
    TopicRef,
    Transactions,
)
from ask.threads.domain.limits import BLOCK
from ask.threads.domain.thread import PostRef, Thread

log = logging.getLogger("ask.inbox")


class IpBlocker(Protocol):
    async def block(self, ip_hash: bytes, until: datetime) -> None: ...


@dataclass(frozen=True, slots=True)
class InboxPage:
    items: list[Thread]
    next_cursor: str | None
    topics: dict[uuid.UUID, TopicRef]


@dataclass(frozen=True, slots=True)
class InboxThread:
    thread: Thread
    follows: Thread | None
    topics: dict[uuid.UUID, TopicRef]


class InboxService:
    def __init__(
        self,
        tx: Transactions,
        threads: ThreadRepository,
        posts: PostLookup,
        topics: TopicDirectory,
        blocks: IpBlocker,
        clock: Clock,
    ) -> None:
        self._tx = tx
        self._threads = threads
        self._posts = posts
        self._topics = topics
        self._blocks = blocks
        self._clock = clock

    async def _refs(self, threads: list[Thread]) -> dict[uuid.UUID, TopicRef]:
        ids = list({t.topic_id for t in threads if t.topic_id is not None})
        return await self._topics.refs(ids, "en") if ids else {}

    async def list(self, query: InboxQuery, page: PageRequest) -> InboxPage:
        async with self._tx.transaction():
            result = await self._threads.inbox(query, page)
            topics = await self._refs(list(result.items))
        return InboxPage(list(result.items), result.next_cursor, topics)

    async def counts(self) -> InboxCounts:
        async with self._tx.transaction():
            return await self._threads.inbox_counts()

    async def _view(self, thread: Thread) -> InboxThread:
        follows = await self._threads.get(thread.follows_id) if thread.follows_id else None
        return InboxThread(thread, follows, await self._refs([thread]))

    async def get(self, thread_id: uuid.UUID) -> InboxThread:
        async with self._tx.transaction():
            thread = await self._threads.get(thread_id)
            if thread is None:
                raise ThreadNotFoundError
            return await self._view(thread)

    async def _change(self, thread_id: uuid.UUID, change: Callable[[Thread], Thread]) -> InboxThread:
        async with self._tx.transaction():
            thread = await self._threads.get(thread_id, for_update=True)
            if thread is None:
                raise ThreadNotFoundError
            changed = change(thread)
            await self._threads.save(changed)
            return await self._view(changed)

    async def accept(self, thread_id: uuid.UUID) -> InboxThread:
        return await self._change(thread_id, lambda t: t.accept(now=self._clock.now()))

    async def decline(self, thread_id: uuid.UUID) -> InboxThread:
        return await self._change(thread_id, lambda t: t.decline(now=self._clock.now()))

    async def close(self, thread_id: uuid.UUID) -> InboxThread:
        return await self._change(thread_id, lambda t: t.close(now=self._clock.now()))

    async def reply(self, thread_id: uuid.UUID, body: str) -> InboxThread:
        return await self._change(thread_id, lambda t: t.reply(body, now=self._clock.now()))

    async def edit_answer(self, thread_id: uuid.UUID, body: str) -> InboxThread:
        return await self._change(thread_id, lambda t: t.edit_answer(body, now=self._clock.now()))

    async def _fresh(self, post: PostRef | None) -> PostRef | None:
        """The post as it looks now, when Content can say so; answering never waits on Content."""
        if post is None:
            return None
        try:
            fresh = await self._posts.find(post.post_id)
        except PostLookupUnavailableError:
            log.info("kept the post snapshot: Content unavailable")
            return None
        return fresh if fresh is not None and fresh.post_id == post.post_id else None

    async def answer(self, thread_id: uuid.UUID, body: str) -> InboxThread:
        async with self._tx.transaction():
            current = await self._threads.get(thread_id)
        if current is None:
            raise ThreadNotFoundError
        fresh = await self._fresh(current.post)

        def answer(t: Thread) -> Thread:
            answered = t.answer(body, now=self._clock.now())
            same_post = fresh is not None and t.post is not None and t.post.post_id == fresh.post_id
            return answered.refresh_snapshot(fresh) if same_post and fresh is not None else answered

        return await self._change(thread_id, answer)

    async def assign_topic(self, thread_id: uuid.UUID, topic_id: uuid.UUID | None) -> InboxThread:
        async with self._tx.transaction():
            if topic_id is not None and not await self._topics.exists(topic_id):
                raise UnknownTopicError
        return await self._change(thread_id, lambda t: t.assign_topic(topic_id, now=self._clock.now()))

    async def move(self, thread_id: uuid.UUID, post_id: uuid.UUID | None) -> InboxThread:
        """Points the thread at a post (checked with Content, strictly) or detaches it (no call)."""
        post = None
        if post_id is not None:
            post = await self._posts.find(post_id)
            if post is None:
                raise PostNotFoundError
        return await self._change(thread_id, lambda t: t.move_to(post, now=self._clock.now()))

    async def delete(self, thread_id: uuid.UUID) -> None:
        """Permanently removes any thread, without blocking its asker."""
        async with self._tx.transaction():
            if not await self._threads.delete(thread_id):
                raise ThreadNotFoundError

    async def spam(self, thread_id: uuid.UUID) -> None:
        """Deletes the thread and blocks the address it came from for 7 days."""
        async with self._tx.transaction():
            if await self._threads.get(thread_id, for_update=True) is None:
                raise ThreadNotFoundError
            ip_hash = await self._threads.ip_hash_of(thread_id)
            await self._threads.delete(thread_id)
            if ip_hash is not None:
                await self._blocks.block(ip_hash, self._clock.now() + BLOCK)
