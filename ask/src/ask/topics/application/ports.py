"""What the topic use cases need from outside the module."""

import uuid
from contextlib import AbstractAsyncContextManager
from typing import Protocol

from ask.topics.domain.topic import Topic


class Transactions(Protocol):
    def transaction(self) -> AbstractAsyncContextManager[None]: ...


class TopicSlugTakenError(Exception):
    pass


class TopicInUseError(Exception):
    """Threads still use the topic."""


class TopicRepository(Protocol):
    async def all(self) -> list[Topic]:
        """All topics, by slug."""
        ...

    async def get(self, topic_id: uuid.UUID) -> Topic | None: ...

    async def get_many(self, ids: list[uuid.UUID]) -> list[Topic]: ...

    async def by_slug(self, slug: str) -> Topic | None: ...

    async def add(self, topic: Topic) -> None:
        """Raises TopicSlugTakenError."""
        ...

    async def save(self, topic: Topic) -> None:
        """Raises TopicSlugTakenError."""
        ...

    async def delete(self, topic_id: uuid.UUID) -> bool:
        """Raises TopicInUseError."""
        ...


class QuestionCounts(Protocol):
    async def answered_by_topic(self) -> dict[uuid.UUID, int]:
        """Answered public questions per topic (from the threads module, through a bridge)."""
        ...
