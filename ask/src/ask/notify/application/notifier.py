"""Pings Sayed on Telegram (ADR 0019): a new work conversation at once, other activity in batches.

A ping carries a kind, a count and a dashboard link, never anything an asker wrote (Telegram is a third
party). Batches live in memory: a restart can drop one ping, never a thread.
"""

import logging
import uuid
from collections import Counter
from datetime import datetime, timedelta
from typing import Literal

from ask.notify.application.ports import MessageSender
from ask.platform.clock import Clock

log = logging.getLogger("ask.notify")

ActivityKind = Literal["work", "conversation", "question"]
QUIET = timedelta(minutes=10)  # a thread is mentioned at most once in this window
_ORDER: tuple[tuple[ActivityKind, str, str], ...] = (
    ("work", "work conversation", "work conversations"),
    ("question", "question", "questions"),
    ("conversation", "conversation", "conversations"),
)


class NullSender:
    """Telegram is not configured."""

    async def send(self, text: str) -> None:
        return None


class Notifier:
    def __init__(self, sender: MessageSender, clock: Clock, dashboard_url: str) -> None:
        self._sender = sender
        self._clock = clock
        self._inbox = f"{dashboard_url.rstrip('/')}/ask/inbox"
        self._batch: Counter[ActivityKind] = Counter()
        self._mentioned: dict[uuid.UUID, datetime] = {}

    async def _send(self, text: str) -> bool:
        try:
            await self._sender.send(text)
        except Exception as exc:  # a ping must never fail a request or the flush loop
            log.warning("telegram ping failed", extra={"error": type(exc).__name__})
            return False
        return True

    def _recently_mentioned(self, thread_id: uuid.UUID, now: datetime) -> bool:
        self._mentioned = {t: at for t, at in self._mentioned.items() if now - at < QUIET}
        if thread_id in self._mentioned:
            return True
        self._mentioned[thread_id] = now
        return False

    async def activity(self, kind: ActivityKind, thread_id: uuid.UUID, *, new: bool) -> None:
        if self._recently_mentioned(thread_id, self._clock.now()):
            return
        if kind == "work" and new:
            await self._send(f"New work conversation · {self._inbox}/work/{thread_id}")
            return
        self._batch[kind] += 1

    async def flush(self) -> None:
        if not self._batch:
            return
        batch, self._batch = self._batch, Counter()
        parts = [f"{n} {one if n == 1 else many}" for kind, one, many in _ORDER if (n := batch[kind])]
        if not await self._send(f"Ask: {', '.join(parts)} waiting · {self._inbox}"):
            self._batch.update(batch)
