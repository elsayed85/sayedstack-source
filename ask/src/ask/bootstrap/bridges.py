"""Connects feature modules: each one names what it needs as a port, and this file answers it with the other
module's adapter. Modules never import each other."""

import uuid
from datetime import datetime

from sqlalchemy import func, select

from ask.notify.application.notifier import Notifier
from ask.platform.db import Database
from ask.privacy.application.ports import LikeRecord, MemberExport
from ask.threads.adapters import schemas as thread_schemas
from ask.threads.adapters.ip_events import PostgresIpEvents
from ask.threads.adapters.repository import PostgresThreadRepository
from ask.threads.application.ports import TopicRef
from ask.threads.domain.thread import Thread
from ask.topics.adapters.repository import PostgresTopicRepository


class TopicsForThreads:
    """threads.TopicDirectory, answered by the topics module."""

    def __init__(self, topics: PostgresTopicRepository) -> None:
        self._topics = topics

    async def exists(self, topic_id: uuid.UUID) -> bool:
        return await self._topics.get(topic_id) is not None

    async def id_for_slug(self, slug: str) -> uuid.UUID | None:
        topic = await self._topics.by_slug(slug)
        return topic.id if topic else None

    async def refs(self, topic_ids: list[uuid.UUID], lang: str) -> dict[uuid.UUID, TopicRef]:
        return {
            t.id: TopicRef(id=t.id, slug=t.slug, name=t.in_lang(lang).name)
            for t in await self._topics.get_many(topic_ids)
        }


class ThreadCountsForTopics:
    """topics.QuestionCounts, answered by the threads module."""

    def __init__(self, threads: PostgresThreadRepository) -> None:
        self._threads = threads

    async def answered_by_topic(self) -> dict[uuid.UUID, int]:
        return await self._threads.answered_counts_by_topic()


class NotifierForThreads:
    """threads.ActivitySink, answered by the notify module. Only the kind and the id cross over."""

    def __init__(self, notifier: Notifier) -> None:
        self._notifier = notifier

    async def thread_activity(self, thread: Thread, *, new: bool) -> None:
        kind = "work" if thread.work is not None else thread.kind.value
        await self._notifier.activity(kind, thread.id, new=new)  # type: ignore[arg-type]


class MemberDataForPrivacy:
    """privacy.MemberData, answered by the threads module."""

    def __init__(self, threads: PostgresThreadRepository, topics: TopicsForThreads) -> None:
        self._threads = threads
        self._topics = topics

    async def erase(self, sub: uuid.UUID) -> None:
        await self._threads.delete_member(sub)

    async def export(self, sub: uuid.UUID) -> MemberExport:
        mine = await self._threads.all_of(sub)
        refs = await self._topics.refs(list({t.topic_id for t in mine if t.topic_id}), "en")
        return MemberExport(
            threads=[thread_schemas.asker_thread(t, refs).model_dump(mode="json") for t in mine],
            likes=[LikeRecord(question_id, at) for question_id, at in await self._threads.likes_of(sub)],
        )


RETENTION_LOCK = 0x41534B01  # "ASK" 1: one retention run at a time across containers


class RetentionStoreForPrivacy:
    """privacy.RetentionStore, answered by the threads module's tables."""

    def __init__(self, db: Database, threads: PostgresThreadRepository, ip_events: PostgresIpEvents) -> None:
        self._db = db
        self._threads = threads
        self._ip = ip_events

    async def try_lock(self) -> bool:
        return bool(
            await self._db.connection().scalar(select(func.pg_try_advisory_xact_lock(RETENTION_LOCK)))
        )

    async def clear_ip_hashes(self, before: datetime) -> int:
        return await self._threads.clear_ip_hashes(before)

    async def delete_idle_anonymous_conversations(self, before: datetime) -> int:
        return await self._threads.delete_idle_anonymous_conversations(before)

    async def purge_ip(self, before: datetime, now: datetime) -> tuple[int, int]:
        return await self._ip.purge(before=before, now=now)
