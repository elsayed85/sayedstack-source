import uuid
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol


class Transactions(Protocol):
    def transaction(self) -> AbstractAsyncContextManager[None]: ...


@dataclass(frozen=True, slots=True)
class LikeRecord:
    question_id: uuid.UUID
    created_at: datetime


@dataclass(frozen=True, slots=True)
class MemberExport:
    threads: list[dict[str, Any]]
    likes: list[LikeRecord]


class MemberData(Protocol):
    async def erase(self, sub: uuid.UUID) -> None: ...

    async def export(self, sub: uuid.UUID) -> MemberExport: ...


class RetentionStore(Protocol):
    async def try_lock(self) -> bool: ...

    async def clear_ip_hashes(self, before: datetime) -> int: ...

    async def delete_idle_anonymous_conversations(self, before: datetime) -> int: ...

    async def purge_ip(self, before: datetime, now: datetime) -> tuple[int, int]: ...
