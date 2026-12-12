"""What the thread use cases need from the outside world. Adapters implement these."""

import uuid
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass
from datetime import datetime
from typing import Literal, Protocol

from ask.platform.pagination import Page, PageRequest
from ask.threads.domain.thread import AskerDisplay, Kind, PostRef, Status, Thread

PublicSort = Literal["newest", "likes"]
InboxTab = Literal["work", "conversations", "questions"]
InboxSort = Literal["activity", "age", "likes"]


@dataclass(frozen=True, slots=True)
class Asker:
    """Who is asking or coming back. A caller may be a signed-in member, hold a return key, both (claiming a
    thread) or neither. `ip_hash` is the keyed hash of their address, for abuse limits only."""

    sub: uuid.UUID | None = None
    display: AskerDisplay | None = None
    key_digest: bytes | None = None
    ip_hash: bytes | None = None


class Transactions(Protocol):
    def transaction(self) -> AbstractAsyncContextManager[None]: ...


@dataclass(frozen=True, slots=True)
class PublicQuery:
    statuses: tuple[Status, ...] = (Status.ANSWERED,)
    topic_id: uuid.UUID | None = None
    post_ids: tuple[uuid.UUID, ...] = ()
    sort: PublicSort = "newest"


@dataclass(frozen=True, slots=True)
class InboxQuery:
    tab: InboxTab
    status: Status | Literal["waiting"] | None = None
    post_id: uuid.UUID | None = None
    about: Literal["post", "general"] | None = None
    topic_id: uuid.UUID | None = None
    q: str | None = None
    sort: InboxSort = "activity"


@dataclass(frozen=True, slots=True)
class InboxCounts:
    """Threads waiting for Sayed, per inbox tab."""

    work: int
    conversations: int
    questions: int


class ThreadRepository(Protocol):
    async def add(
        self, thread: Thread, *, return_key_digest: bytes | None, ip_hash: bytes | None
    ) -> None: ...

    async def get(self, thread_id: uuid.UUID, *, for_update: bool = False) -> Thread | None: ...

    async def get_by_key(self, digest: bytes) -> Thread | None: ...

    async def save(self, thread: Thread) -> None:
        """Writes the thread's fields and its messages (new ones inserted, edited ones updated)."""
        ...

    async def delete(self, thread_id: uuid.UUID) -> bool: ...

    async def ip_hash_of(self, thread_id: uuid.UUID) -> bytes | None: ...

    async def list_public(self, query: PublicQuery, page: PageRequest) -> Page[Thread]: ...

    async def count_public(self, query: PublicQuery) -> int: ...

    async def follow_ups(self, thread_id: uuid.UUID) -> list[Thread]:
        """Public questions that follow up this one, oldest first."""
        ...

    async def follow_up_counts(self, thread_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]: ...

    async def answered_counts_by_topic(self) -> dict[uuid.UUID, int]: ...

    async def list_mine(self, sub: uuid.UUID, page: PageRequest) -> Page[Thread]: ...

    async def unseen_count(self, sub: uuid.UUID) -> int: ...

    async def inbox(self, query: InboxQuery, page: PageRequest) -> Page[Thread]: ...

    async def inbox_counts(self) -> InboxCounts: ...

    async def pending_count(self, *, sub: uuid.UUID | None, ip_hash: bytes | None) -> int:
        """Pending questions of a member, or of anonymous askers from one IP hash."""
        ...

    async def like(self, thread_id: uuid.UUID, sub: uuid.UUID, now: datetime) -> bool:
        """True when the like is new; the thread's like count follows in the same transaction."""
        ...

    async def unlike(self, thread_id: uuid.UUID, sub: uuid.UUID) -> bool: ...

    async def liked(self, sub: uuid.UUID, thread_ids: list[uuid.UUID]) -> set[uuid.UUID]: ...

    async def claim(self, thread_id: uuid.UUID, sub: uuid.UUID, display: AskerDisplay | None) -> None:
        """The thread now belongs to the member; its return key stops working."""
        ...


@dataclass(frozen=True, slots=True)
class TopicRef:
    id: uuid.UUID
    slug: str
    name: str


class TopicDirectory(Protocol):
    """The topics module, seen from threads (through a bridge)."""

    async def exists(self, topic_id: uuid.UUID) -> bool: ...

    async def id_for_slug(self, slug: str) -> uuid.UUID | None: ...

    async def refs(self, topic_ids: list[uuid.UUID], lang: str) -> dict[uuid.UUID, TopicRef]: ...


class PostLookupUnavailableError(Exception):
    """Content could not be asked (down, slow or answering errors)."""


class PostLookup(Protocol):
    async def find(self, post_id: uuid.UUID) -> PostRef | None:
        """The published post as it is now, or None when it is unknown or not published."""
        ...


class ActivitySink(Protocol):
    async def thread_activity(self, thread: Thread, *, new: bool) -> None:
        """Called after a commit when an asker started a thread or wrote in one. Must never raise."""
        ...


class Limits(Protocol):
    """Abuse limits (design §7.3). Each check raises when the asker is over a limit and otherwise records the
    action; it runs inside the use case's transaction."""

    async def before_thread(self, asker: Asker, kind: Kind) -> None: ...

    async def before_message(self, asker: Asker) -> None: ...
