"""What askers do (ADR 0019): ask anonymously or signed in, come back with a return key or as a member, write
in their conversation, edit a pending question, delete their thread."""

import uuid
from dataclasses import dataclass, replace

from ask.platform.clock import Clock
from ask.platform.pagination import Page, PageRequest
from ask.threads.application.errors import PostNotFoundError, ThreadNotFoundError, UnknownTopicError
from ask.threads.application.ports import (
    ActivitySink,
    Asker,
    Limits,
    PostLookup,
    ThreadRepository,
    TopicDirectory,
    TopicRef,
    Transactions,
)
from ask.threads.domain import return_key
from ask.threads.domain.errors import InvalidThreadError
from ask.threads.domain.thread import AskerDisplay, Kind, Status, Thread
from ask.threads.domain.work import WorkDetails


@dataclass(frozen=True, slots=True)
class CreateThread:
    kind: Kind
    body: str
    title: str | None = None
    topic_id: uuid.UUID | None = None
    post_id: uuid.UUID | None = None
    follows_id: uuid.UUID | None = None
    nickname: str | None = None
    show_identity: bool = False
    work: WorkDetails | None = None


@dataclass(frozen=True, slots=True)
class Created:
    thread: Thread
    return_key: str | None


class AskingService:
    def __init__(
        self,
        tx: Transactions,
        threads: ThreadRepository,
        posts: PostLookup,
        limits: Limits,
        activity: ActivitySink,
        topics: TopicDirectory,
        clock: Clock,
    ) -> None:
        self._tx = tx
        self._threads = threads
        self._posts = posts
        self._limits = limits
        self._activity = activity
        self._topics = topics
        self._clock = clock

    def _start(self, cmd: CreateThread, asker: Asker) -> Thread:
        thread = Thread.start(
            kind=cmd.kind,
            body=cmd.body,
            title=cmd.title,
            topic_id=cmd.topic_id,
            asker_sub=asker.sub,
            nickname=cmd.nickname,
            show_identity=cmd.show_identity,
            post=None,
            work=cmd.work,
            follows_id=cmd.follows_id,
            now=self._clock.now(),
        )
        return replace(thread, asker_display=asker.display) if asker.sub is not None else thread

    async def create(self, cmd: CreateThread, asker: Asker) -> Created:
        thread = self._start(cmd, asker)  # field rules first: no call to Content for a thread that fails them
        if cmd.post_id is not None:
            post = await self._posts.find(cmd.post_id)
            if post is None:
                raise PostNotFoundError
            thread = replace(thread, post=post)
        key = None if asker.sub is not None else return_key.generate()
        async with self._tx.transaction():
            if cmd.follows_id is not None:
                parent = await self._threads.get(cmd.follows_id)
                if parent is None or parent.kind is not Kind.QUESTION or parent.status is not Status.ANSWERED:
                    raise InvalidThreadError("follows_id", "must be an answered public question")
            await self._check_topic(cmd.topic_id)
            await self._limits.before_thread(asker, cmd.kind)
            await self._threads.add(
                thread, return_key_digest=return_key.digest(key) if key else None, ip_hash=asker.ip_hash
            )
        await self._activity.thread_activity(thread, new=True)
        return Created(thread, key)

    async def _check_topic(self, topic_id: uuid.UUID | None) -> None:
        if topic_id is not None and not await self._topics.exists(topic_id):
            raise UnknownTopicError

    async def topic_refs(self, threads: list[Thread], lang: str = "en") -> dict[uuid.UUID, TopicRef]:
        ids = list({t.topic_id for t in threads if t.topic_id is not None})
        if not ids:
            return {}
        async with self._tx.transaction():
            return await self._topics.refs(ids, lang)

    def decoy(self, cmd: CreateThread, asker: Asker) -> Created:
        """What a bot that filled the honeypot sees: a success that stored nothing."""
        thread = self._start(cmd, asker)
        return Created(thread, None if asker.sub is not None else return_key.generate())

    async def _owned(self, thread_id: uuid.UUID, asker: Asker, *, for_update: bool = False) -> Thread:
        thread = await self._threads.get(thread_id, for_update=for_update)
        if thread is None:
            raise ThreadNotFoundError
        if asker.sub is not None and thread.asker_sub == asker.sub:
            return thread
        if asker.key_digest is not None:
            keyed = await self._threads.get_by_key(asker.key_digest)
            if keyed is not None and keyed.id == thread.id:
                return thread
        raise ThreadNotFoundError

    async def by_key(self, digest: bytes) -> Thread:
        async with self._tx.transaction():
            thread = await self._threads.get_by_key(digest)
        if thread is None:
            raise ThreadNotFoundError
        return thread

    async def for_asker(self, thread_id: uuid.UUID, asker: Asker) -> Thread:
        async with self._tx.transaction():
            return await self._owned(thread_id, asker)

    async def write(self, thread_id: uuid.UUID, asker: Asker, body: str) -> Thread:
        async with self._tx.transaction():
            thread = await self._owned(thread_id, asker, for_update=True)
            written = thread.write(body, now=self._clock.now())
            await self._limits.before_message(asker)
            await self._threads.save(written)
        await self._activity.thread_activity(written, new=False)
        return written

    async def edit_pending(
        self, thread_id: uuid.UUID, asker: Asker, *, title: str | None, body: str, topic_id: uuid.UUID | None
    ) -> Thread:
        async with self._tx.transaction():
            thread = await self._owned(thread_id, asker, for_update=True)
            edited = thread.edit_pending(title=title, body=body, topic_id=topic_id, now=self._clock.now())
            await self._check_topic(topic_id)
            await self._threads.save(edited)
        return edited

    async def delete(self, thread_id: uuid.UUID, asker: Asker) -> None:
        async with self._tx.transaction():
            await self._owned(thread_id, asker, for_update=True)
            await self._threads.delete(thread_id)

    async def mark_seen(self, thread_id: uuid.UUID, asker: Asker) -> None:
        async with self._tx.transaction():
            thread = await self._owned(thread_id, asker, for_update=True)
            await self._threads.save(thread.mark_seen(now=self._clock.now()))

    async def mine(self, sub: uuid.UUID, page: PageRequest) -> Page[Thread]:
        async with self._tx.transaction():
            return await self._threads.list_mine(sub, page)

    async def unseen(self, sub: uuid.UUID) -> int:
        async with self._tx.transaction():
            return await self._threads.unseen_count(sub)

    async def claim(
        self, thread_id: uuid.UUID, *, sub: uuid.UUID, display: AskerDisplay | None, key_digest: bytes
    ) -> Thread:
        """An anonymous asker signs in and keeps their thread: it moves to their account, the key retires."""
        async with self._tx.transaction():
            keyed = await self._threads.get_by_key(key_digest)
            if keyed is None or keyed.id != thread_id:
                raise ThreadNotFoundError
            await self._threads.claim(thread_id, sub, display)
            claimed = await self._threads.get(thread_id)
        assert claimed is not None
        return claimed
