"""Topic request and response bodies."""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from ask.platform.text import InputModel
from ask.topics.application.service import CountedTopic
from ask.topics.domain.topic import Topic, Translation


class TranslationIn(InputModel):
    name: str = Field(max_length=200)
    description: str | None = Field(None, max_length=1000)


class TopicIn(InputModel):
    slug: str = Field(max_length=200)
    translations: dict[str, TranslationIn] = Field(description="`en` required; also `de`, `ar`", max_length=3)

    def domain(self) -> dict[str, Translation]:
        return {lang: Translation(t.name, t.description) for lang, t in self.translations.items()}


class TranslationOut(BaseModel):
    name: str
    description: str | None


class AdminTopicOut(BaseModel):
    id: uuid.UUID
    slug: str
    translations: dict[str, TranslationOut]
    question_count: int
    created_at: datetime
    updated_at: datetime


class PublicTopicOut(BaseModel):
    id: uuid.UUID
    slug: str
    name: str
    description: str | None
    question_count: int = Field(description="Answered public questions in this topic")


def admin_topic(t: Topic, question_count: int = 0) -> AdminTopicOut:
    return AdminTopicOut(
        id=t.id,
        slug=t.slug,
        translations={
            lang: TranslationOut(name=x.name, description=x.description) for lang, x in t.translations.items()
        },
        question_count=question_count,
        created_at=t.created_at,
        updated_at=t.updated_at,
    )


def public_topic(c: CountedTopic, lang: str) -> PublicTopicOut:
    t = c.topic.in_lang(lang)
    return PublicTopicOut(
        id=c.topic.id,
        slug=c.topic.slug,
        name=t.name,
        description=t.description,
        question_count=c.question_count,
    )
