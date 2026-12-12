"""Telegram pings (ADR 0019): new work at once, everything else batched; links only, never content."""

import logging
import uuid

import pytest

from ask.notify.application.notifier import Notifier
from tests.support.fakes import FakeClock

DASH = "https://dashboard.sayedstack.com"


class Recorder:
    def __init__(self, fail: bool = False) -> None:
        self.sent: list[str] = []
        self.fail = fail

    async def send(self, text: str) -> None:
        if self.fail:
            raise RuntimeError("telegram is down")
        self.sent.append(text)


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


async def test_new_work_sends_at_once_with_link_only(clock: FakeClock) -> None:
    sender = Recorder()
    thread_id = uuid.uuid7()
    await Notifier(sender, clock, DASH).activity("work", thread_id, new=True)
    assert sender.sent == [f"New work conversation · {DASH}/ask/inbox/work/{thread_id}"]


async def test_other_activity_batched_until_flush(clock: FakeClock) -> None:
    sender = Recorder()
    n = Notifier(sender, clock, DASH)
    await n.activity("question", uuid.uuid7(), new=True)
    await n.activity("question", uuid.uuid7(), new=True)
    await n.activity("conversation", uuid.uuid7(), new=False)
    assert sender.sent == []
    await n.flush()
    assert sender.sent == [f"Ask: 2 questions, 1 conversation waiting · {DASH}/ask/inbox"]
    await n.flush()
    assert len(sender.sent) == 1


async def test_work_follow_up_activity_is_batched_as_work(clock: FakeClock) -> None:
    sender = Recorder()
    n = Notifier(sender, clock, DASH)
    await n.activity("work", uuid.uuid7(), new=False)
    await n.activity("work", uuid.uuid7(), new=False)
    await n.flush()
    assert sender.sent == [f"Ask: 2 work conversations waiting · {DASH}/ask/inbox"]


async def test_same_thread_mentioned_once_per_10_minutes(clock: FakeClock) -> None:
    sender = Recorder()
    n = Notifier(sender, clock, DASH)
    thread_id = uuid.uuid7()
    await n.activity("conversation", thread_id, new=True)
    clock.advance(minutes=5)
    await n.activity("conversation", thread_id, new=False)
    await n.flush()
    assert sender.sent == [f"Ask: 1 conversation waiting · {DASH}/ask/inbox"]
    clock.advance(minutes=6)
    await n.activity("conversation", thread_id, new=False)
    await n.flush()
    assert len(sender.sent) == 2


async def test_send_failure_is_swallowed_and_logged(
    clock: FakeClock, caplog: pytest.LogCaptureFixture
) -> None:
    sender = Recorder(fail=True)
    n = Notifier(sender, clock, DASH)
    with caplog.at_level(logging.WARNING, logger="ask.notify"):
        await n.activity("work", uuid.uuid7(), new=True)
        await n.activity("question", uuid.uuid7(), new=True)
        await n.flush()
    assert len([r for r in caplog.records if r.name == "ask.notify"]) == 2
    sender.fail = False
    await n.flush()  # the batch that failed is tried again
    assert sender.sent == [f"Ask: 1 question waiting · {DASH}/ask/inbox"]
