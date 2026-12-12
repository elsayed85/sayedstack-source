"""Managing and reading topics."""

import uuid
from dataclasses import dataclass

from ask.platform.clock import Clock
from ask.topics.application.ports import QuestionCounts, TopicRepository, Transactions
from ask.topics.domain.topic import Topic, Translation


class TopicNotFoundError(Exception):
    pass


@dataclass(frozen=True, slots=True)
class CountedTopic:
    topic: Topic
    question_count: int


class TopicService:
    def __init__(
        self, tx: Transactions, topics: TopicRepository, counts: QuestionCounts, clock: Clock
    ) -> None:
        self._tx = tx
        self._topics = topics
        self._counts = counts
        self._clock = clock

    async def counted(self) -> list[CountedTopic]:
        async with self._tx.transaction():
            topics = await self._topics.all()
            counts = await self._counts.answered_by_topic()
        return [CountedTopic(t, counts.get(t.id, 0)) for t in topics]

    async def create(self, *, slug: str, translations: dict[str, Translation]) -> Topic:
        topic = Topic.create(slug=slug, translations=translations, now=self._clock.now())
        async with self._tx.transaction():
            await self._topics.add(topic)
        return topic

    async def update(self, topic_id: uuid.UUID, *, slug: str, translations: dict[str, Translation]) -> Topic:
        async with self._tx.transaction():
            topic = await self._topics.get(topic_id)
            if topic is None:
                raise TopicNotFoundError
            changed = topic.update(slug=slug, translations=translations, now=self._clock.now())
            await self._topics.save(changed)
        return changed

    async def delete(self, topic_id: uuid.UUID) -> None:
        async with self._tx.transaction():
            if not await self._topics.delete(topic_id):
                raise TopicNotFoundError
