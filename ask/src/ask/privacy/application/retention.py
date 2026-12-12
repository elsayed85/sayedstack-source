"""Retention (ADR 0019): IP hashes 7 days, idle anonymous conversations 12 months."""

from dataclasses import dataclass
from datetime import timedelta

from ask.platform.clock import Clock
from ask.privacy.application.ports import RetentionStore, Transactions

IP_DAYS = timedelta(days=7)
IDLE_CONVERSATION = timedelta(days=365)


@dataclass(frozen=True, slots=True)
class RetentionReport:
    ip_hashes_cleared: int
    ip_events_deleted: int
    blocks_deleted: int
    conversations_deleted: int


class RetentionService:
    def __init__(self, tx: Transactions, store: RetentionStore, clock: Clock) -> None:
        self._tx = tx
        self._store = store
        self._clock = clock

    async def run(self) -> RetentionReport:
        now = self._clock.now()
        async with self._tx.transaction():
            if not await self._store.try_lock():
                return RetentionReport(0, 0, 0, 0)
            cleared = await self._store.clear_ip_hashes(now - IP_DAYS)
            events, blocks = await self._store.purge_ip(now - IP_DAYS, now)
            conversations = await self._store.delete_idle_anonymous_conversations(now - IDLE_CONVERSATION)
        return RetentionReport(cleared, events, blocks, conversations)
