"""Builders for domain tests."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from ask.threads.domain.thread import Kind, Thread
from ask.threads.domain.work import WorkDetails

T0 = datetime(2026, 12, 6, 12, 0, tzinfo=UTC)
MEMBER = uuid.UUID("0193f3c4-0000-7000-8000-000000000002")


def later(minutes: int) -> datetime:
    return T0 + timedelta(minutes=minutes)


def question(**overrides: Any) -> Thread:
    fields: dict[str, Any] = {
        "kind": Kind.QUESTION,
        "body": "How do you keep agents reliable?",
        "title": None,
        "topic_id": None,
        "asker_sub": None,
        "nickname": None,
        "show_identity": False,
        "post": None,
        "work": None,
        "follows_id": None,
        "now": T0,
    }
    fields.update(overrides)
    return Thread.start(**fields)


def conversation(**overrides: Any) -> Thread:
    return question(kind=Kind.CONVERSATION, body="Hi Sayed, a private question.", **overrides)


def work(**overrides: Any) -> WorkDetails:
    fields: dict[str, Any] = {
        "purpose": "hiring",
        "name": "Lena",
        "company": "Acme",
        "link": "https://acme.example/jobs/42",
        "contact": "lena@acme.example",
    }
    fields.update(overrides)
    return WorkDetails.create(**fields)
