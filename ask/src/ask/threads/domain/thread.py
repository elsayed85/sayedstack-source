"""Threads (ADR 0019): a public question with one answer, or a private conversation that goes back and forth.

Every change returns a new `Thread`; the rules of design §7.4 decide which changes are allowed.
"""

import uuid
from dataclasses import dataclass, replace
from datetime import datetime
from enum import StrEnum

from ask.threads.domain.errors import IllegalTransitionError, InvalidThreadError, StreakLimitError
from ask.threads.domain.work import WorkDetails

MAX_TITLE = 120
MAX_QUESTION = 2_000
MAX_MESSAGE = 4_000
MAX_ANSWER = 20_000
MAX_NICKNAME = 40
MAX_STREAK = 5  # asker messages in a row, the opening one included


class Kind(StrEnum):
    QUESTION = "question"
    CONVERSATION = "conversation"


class Status(StrEnum):
    PENDING = "pending"
    OPEN = "open"
    ANSWERED = "answered"
    DECLINED = "declined"
    AWAITING_OWNER = "awaiting_owner"
    AWAITING_ASKER = "awaiting_asker"
    CLOSED = "closed"


PUBLIC_STATUSES = frozenset({Status.OPEN, Status.ANSWERED})
WAITING_STATUSES = frozenset({Status.PENDING, Status.OPEN, Status.AWAITING_OWNER})


class Author(StrEnum):
    ASKER = "asker"
    OWNER = "owner"


@dataclass(frozen=True, slots=True)
class Message:
    id: uuid.UUID
    author: Author
    body: str
    created_at: datetime
    edited_at: datetime | None = None


@dataclass(frozen=True, slots=True)
class AskerDisplay:
    """A member's GitHub name, login and avatar when they asked. Sayed always sees it; the public only when
    the member opted in (`show_identity`)."""

    name: str | None
    login: str | None
    picture: str | None


@dataclass(frozen=True, slots=True)
class PostRef:
    """A blog post the thread is about: Content's id plus what it looked like when the reference was set."""

    post_id: uuid.UUID
    lang: str
    slug: str
    title: str


def _body(text: str, limit: int) -> str:
    text = text.strip()
    if not text:
        raise InvalidThreadError("body", "must not be empty")
    if len(text) > limit:
        raise InvalidThreadError("body", f"at most {limit} characters")
    return text


def _title(text: str | None) -> str | None:
    if text is None or not text.strip():
        return None
    text = text.strip()
    if len(text) > MAX_TITLE:
        raise InvalidThreadError("title", f"at most {MAX_TITLE} characters")
    return text


@dataclass(frozen=True, slots=True)
class Thread:
    id: uuid.UUID
    kind: Kind
    status: Status
    title: str | None
    topic_id: uuid.UUID | None
    asker_sub: uuid.UUID | None
    nickname: str | None
    show_identity: bool
    post: PostRef | None
    work: WorkDetails | None
    follows_id: uuid.UUID | None
    messages: tuple[Message, ...]
    like_count: int
    asker_streak: int
    created_at: datetime
    updated_at: datetime
    last_message_at: datetime
    answered_at: datetime | None
    asker_seen_at: datetime | None
    asker_display: AskerDisplay | None = None

    @classmethod
    def start(
        cls,
        *,
        kind: Kind,
        body: str,
        title: str | None,
        topic_id: uuid.UUID | None,
        asker_sub: uuid.UUID | None,
        nickname: str | None,
        show_identity: bool,
        post: PostRef | None,
        work: WorkDetails | None,
        follows_id: uuid.UUID | None,
        now: datetime,
    ) -> Thread:
        is_question = kind is Kind.QUESTION
        text = _body(body, MAX_QUESTION if is_question else MAX_MESSAGE)
        if work is not None and is_question:
            raise InvalidThreadError("work", "only a conversation can be about work")
        nickname = nickname.strip() or None if nickname else None
        if nickname is not None:
            if is_question:
                raise InvalidThreadError("nickname", "public questions show no free-text name")
            if len(nickname) > MAX_NICKNAME:
                raise InvalidThreadError("nickname", f"at most {MAX_NICKNAME} characters")
        if show_identity and not (is_question and asker_sub is not None):
            raise InvalidThreadError(
                "show_identity", "only a signed-in member's public question shows a name"
            )
        if follows_id is not None and not is_question:
            raise InvalidThreadError("follows_id", "only a public question can follow up an answer")
        return cls(
            id=uuid.uuid7(),
            kind=kind,
            status=Status.PENDING if is_question else Status.AWAITING_OWNER,
            title=_title(title),
            topic_id=topic_id,
            asker_sub=asker_sub,
            nickname=nickname,
            show_identity=show_identity,
            post=post,
            work=work,
            follows_id=follows_id,
            messages=(Message(uuid.uuid7(), Author.ASKER, text, now),),
            like_count=0,
            asker_streak=1,
            created_at=now,
            updated_at=now,
            last_message_at=now,
            answered_at=None,
            asker_seen_at=None,
        )

    # --- what it is

    @property
    def question(self) -> Message:
        """The opening message."""
        return self.messages[0]

    @property
    def answer_message(self) -> Message | None:
        """A question's answer: its owner message."""
        if self.kind is not Kind.QUESTION:
            return None
        return next((m for m in self.messages if m.author is Author.OWNER), None)

    @property
    def is_public(self) -> bool:
        return self.kind is Kind.QUESTION and self.status in PUBLIC_STATUSES

    @property
    def is_waiting(self) -> bool:
        """Waiting for Sayed: counted in the inbox tabs and the nav badge."""
        return self.status in WAITING_STATUSES

    @property
    def has_unseen_reply(self) -> bool:
        """Sayed answered or replied since the asker last looked (the answered dot). Editing an answer
        does not count: a typo fix is not news."""
        latest = max((m.created_at for m in self.messages if m.author is Author.OWNER), default=None)
        return latest is not None and (self.asker_seen_at is None or latest > self.asker_seen_at)

    # --- changes

    def _require(self, action: str, kind: Kind, *statuses: Status) -> None:
        if self.kind is not kind or self.status not in statuses:
            raise IllegalTransitionError(action, f"a {self.status.value} {self.kind.value}")

    def _with_message(self, author: Author, body: str, status: Status, now: datetime) -> Thread:
        message = Message(uuid.uuid7(), author, body, now)
        return replace(
            self, messages=(*self.messages, message), status=status, updated_at=now, last_message_at=now
        )

    def accept(self, *, now: datetime) -> Thread:
        self._require("accept", Kind.QUESTION, Status.PENDING)
        return replace(self, status=Status.OPEN, updated_at=now)

    def decline(self, *, now: datetime) -> Thread:
        self._require("decline", Kind.QUESTION, Status.PENDING, Status.OPEN)
        return replace(self, status=Status.DECLINED, updated_at=now)

    def answer(self, body: str, *, now: datetime) -> Thread:
        self._require("answer", Kind.QUESTION, Status.PENDING, Status.OPEN)
        answered = self._with_message(Author.OWNER, _body(body, MAX_ANSWER), Status.ANSWERED, now)
        return replace(answered, answered_at=now)

    def edit_answer(self, body: str, *, now: datetime) -> Thread:
        self._require("edit the answer of", Kind.QUESTION, Status.ANSWERED)
        text = _body(body, MAX_ANSWER)
        messages = tuple(
            replace(m, body=text, edited_at=now) if m.author is Author.OWNER else m for m in self.messages
        )
        return replace(self, messages=messages, updated_at=now)

    def edit_pending(
        self, *, title: str | None, body: str, topic_id: uuid.UUID | None, now: datetime
    ) -> Thread:
        self._require("edit", Kind.QUESTION, Status.PENDING)
        opening = replace(self.question, body=_body(body, MAX_QUESTION), edited_at=now)
        return replace(self, title=_title(title), topic_id=topic_id, messages=(opening,), updated_at=now)

    def reply(self, body: str, *, now: datetime) -> Thread:
        self._require("reply to", Kind.CONVERSATION, Status.AWAITING_OWNER, Status.AWAITING_ASKER)
        replied = self._with_message(Author.OWNER, _body(body, MAX_MESSAGE), Status.AWAITING_ASKER, now)
        return replace(replied, asker_streak=0)

    def write(self, body: str, *, now: datetime) -> Thread:
        """The asker writes in their conversation; writing in a closed one reopens it."""
        self._require(
            "write in", Kind.CONVERSATION, Status.AWAITING_OWNER, Status.AWAITING_ASKER, Status.CLOSED
        )
        text = _body(body, MAX_MESSAGE)
        if self.asker_streak >= MAX_STREAK:
            raise StreakLimitError
        written = self._with_message(Author.ASKER, text, Status.AWAITING_OWNER, now)
        return replace(written, asker_streak=self.asker_streak + 1)

    def close(self, *, now: datetime) -> Thread:
        self._require("close", Kind.CONVERSATION, Status.AWAITING_OWNER, Status.AWAITING_ASKER)
        return replace(self, status=Status.CLOSED, asker_streak=0, updated_at=now)  # the asker may reopen

    def assign_topic(self, topic_id: uuid.UUID | None, *, now: datetime) -> Thread:
        return replace(self, topic_id=topic_id, updated_at=now)

    def move_to(self, post: PostRef | None, *, now: datetime) -> Thread:
        return replace(self, post=post, updated_at=now)

    def refresh_snapshot(self, post: PostRef) -> Thread:
        """The same post as it looks now (title or slug may have changed)."""
        return replace(self, post=post)

    def mark_seen(self, *, now: datetime) -> Thread:
        return replace(self, asker_seen_at=now)
