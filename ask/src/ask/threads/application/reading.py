"""What everyone reads (ADR 0019): answered public questions on the wall and under blog posts, and likes."""

import uuid
from dataclasses import dataclass, replace

from ask.platform.clock import Clock
from ask.platform.pagination import PageRequest
from ask.threads.application.errors import NotLikeableError, ThreadNotFoundError
from ask.threads.application.ports import (
    PublicQuery,
    ThreadRepository,
    TopicDirectory,
    TopicRef,
    Transactions,
)
from ask.threads.domain.thread import Status, Thread


@dataclass(frozen=True, slots=True)
class PublicPage:
    items: list[Thread]
    follow_up_counts: dict[uuid.UUID, int]
    next_cursor: str | None
    total: int
    topics: dict[uuid.UUID, TopicRef]


@dataclass(frozen=True, slots=True)
class PublicDetail:
    thread: Thread
    follow_ups: list[Thread]
    follow_up_counts: dict[uuid.UUID, int]
    topics: dict[uuid.UUID, TopicRef]


@dataclass(frozen=True, slots=True)
class LikeState:
    liked: bool
    like_count: int


class ReadingService:
    def __init__(
        self, tx: Transactions, threads: ThreadRepository, topics: TopicDirectory, clock: Clock
    ) -> None:
        self._tx = tx
        self._threads = threads
        self._topics = topics
        self._clock = clock

    async def _refs(self, threads: list[Thread], lang: str) -> dict[uuid.UUID, TopicRef]:
        ids = list({t.topic_id for t in threads if t.topic_id is not None})
        return await self._topics.refs(ids, lang) if ids else {}

    async def questions(
        self, query: PublicQuery, page: PageRequest, *, topic_slug: str | None = None, lang: str = "en"
    ) -> PublicPage:
        async with self._tx.transaction():
            if topic_slug is not None:
                topic_id = await self._topics.id_for_slug(topic_slug)
                if topic_id is None:
                    return PublicPage([], {}, None, 0, {})
                query = replace(query, topic_id=topic_id)
            result = await self._threads.list_public(query, page)
            total = await self._threads.count_public(query)
            counts = await self._threads.follow_up_counts([t.id for t in result.items])
            topics = await self._refs(list(result.items), lang)
        return PublicPage(list(result.items), counts, result.next_cursor, total, topics)

    async def question(self, thread_id: uuid.UUID, *, lang: str = "en") -> PublicDetail:
        async with self._tx.transaction():
            thread = await self._threads.get(thread_id)
            if thread is None or not thread.is_public:
                raise ThreadNotFoundError
            follow_ups = await self._threads.follow_ups(thread_id)
            counts = await self._threads.follow_up_counts([thread_id, *(t.id for t in follow_ups)])
            topics = await self._refs([thread, *follow_ups], lang)
        return PublicDetail(thread, follow_ups, counts, topics)

    async def _public(self, thread_id: uuid.UUID) -> Thread:
        thread = await self._threads.get(thread_id, for_update=True)
        if thread is None or not thread.is_public:
            raise ThreadNotFoundError
        return thread

    async def like(self, thread_id: uuid.UUID, sub: uuid.UUID) -> LikeState:
        async with self._tx.transaction():
            thread = await self._public(thread_id)
            if thread.status is not Status.ANSWERED:
                raise NotLikeableError
            added = await self._threads.like(thread_id, sub, self._clock.now())
        return LikeState(True, thread.like_count + (1 if added else 0))

    async def unlike(self, thread_id: uuid.UUID, sub: uuid.UUID) -> LikeState:
        async with self._tx.transaction():
            thread = await self._public(thread_id)
            removed = await self._threads.unlike(thread_id, sub)
        return LikeState(False, thread.like_count - (1 if removed else 0))

    async def liked(self, sub: uuid.UUID, thread_ids: list[uuid.UUID]) -> list[uuid.UUID]:
        async with self._tx.transaction():
            found = await self._threads.liked(sub, thread_ids)
        return [t for t in dict.fromkeys(thread_ids) if t in found]
