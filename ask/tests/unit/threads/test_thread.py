import uuid
from collections.abc import Callable

import pytest

from ask.threads.domain.errors import IllegalTransitionError, InvalidThreadError, StreakLimitError
from ask.threads.domain.thread import (
    MAX_ANSWER,
    MAX_MESSAGE,
    MAX_QUESTION,
    MAX_TITLE,
    Author,
    Kind,
    PostRef,
    Status,
    Thread,
)
from tests.unit.threads.factories import MEMBER, T0, conversation, later, question, work

Action = Callable[[Thread], Thread]
ACTIONS: dict[str, Action] = {
    "accept": lambda t: t.accept(now=later(1)),
    "decline": lambda t: t.decline(now=later(1)),
    "answer": lambda t: t.answer("An answer.", now=later(1)),
    "edit_answer": lambda t: t.edit_answer("A better answer.", now=later(1)),
    "edit_pending": lambda t: t.edit_pending(title=None, body="Edited.", topic_id=None, now=later(1)),
    "reply": lambda t: t.reply("A reply.", now=later(1)),
    "write": lambda t: t.write("More.", now=later(1)),
    "close": lambda t: t.close(now=later(1)),
}


def in_status(status: Status) -> Thread:
    q = question()
    match status:
        case Status.PENDING:
            return q
        case Status.OPEN:
            return q.accept(now=T0)
        case Status.ANSWERED:
            return q.answer("An answer.", now=T0)
        case Status.DECLINED:
            return q.decline(now=T0)
    raise AssertionError(status)


QUESTION_LEGAL = {
    (Status.PENDING, "accept"): Status.OPEN,
    (Status.PENDING, "answer"): Status.ANSWERED,
    (Status.OPEN, "answer"): Status.ANSWERED,
    (Status.PENDING, "decline"): Status.DECLINED,
    (Status.OPEN, "decline"): Status.DECLINED,
    (Status.ANSWERED, "edit_answer"): Status.ANSWERED,
    (Status.PENDING, "edit_pending"): Status.PENDING,
}
QUESTION_STATUSES = (Status.PENDING, Status.OPEN, Status.ANSWERED, Status.DECLINED)


@pytest.mark.parametrize(("status", "action"), sorted(QUESTION_LEGAL))
def test_question_lifecycle_legal(status: Status, action: str) -> None:
    assert ACTIONS[action](in_status(status)).status is QUESTION_LEGAL[(status, action)]


@pytest.mark.parametrize(
    ("status", "action"),
    [(s, a) for s in QUESTION_STATUSES for a in ACTIONS if (s, a) not in QUESTION_LEGAL],
)
def test_question_illegal_transitions(status: Status, action: str) -> None:
    with pytest.raises(IllegalTransitionError):
        ACTIONS[action](in_status(status))


def test_question_starts_pending_with_the_asker_message() -> None:
    q = question(title="  Agents  ")
    assert q.status is Status.PENDING
    assert q.title == "Agents"
    assert [m.author for m in q.messages] == [Author.ASKER]
    assert q.question is q.messages[0]
    assert q.answer_message is None
    assert q.is_waiting


def test_answer_and_edit_answer() -> None:
    q = question().answer("First.", now=later(5))
    assert q.answer_message is not None
    assert q.answer_message.body == "First."
    assert q.answered_at == later(5)
    edited = q.edit_answer("Second.", now=later(9))
    assert edited.answer_message is not None
    assert edited.answer_message.body == "Second."
    assert edited.answer_message.edited_at == later(9)
    assert len(edited.messages) == 2


def test_edit_pending_replaces_the_question() -> None:
    q = question().edit_pending(title="New", body="New body", topic_id=None, now=later(2))
    assert q.title == "New"
    assert q.question.body == "New body"
    assert len(q.messages) == 1


def test_conversation_alternates() -> None:
    c = conversation()
    assert c.status is Status.AWAITING_OWNER
    replied = c.reply("Hello!", now=later(1))
    assert replied.status is Status.AWAITING_ASKER
    assert replied.asker_streak == 0
    written = replied.write("Thanks.", now=later(2))
    assert written.status is Status.AWAITING_OWNER
    assert [m.author for m in written.messages] == [Author.ASKER, Author.OWNER, Author.ASKER]
    assert written.close(now=later(3)).status is Status.CLOSED
    assert replied.close(now=later(3)).status is Status.CLOSED
    reopened = written.close(now=later(3)).write("One more thing.", now=later(4))
    assert reopened.status is Status.AWAITING_OWNER
    with pytest.raises(IllegalTransitionError):
        written.close(now=later(3)).reply("No.", now=later(4))
    with pytest.raises(IllegalTransitionError):
        written.close(now=later(3)).close(now=later(4))


@pytest.mark.parametrize("action", ["accept", "decline", "answer", "edit_answer", "edit_pending"])
def test_question_actions_refused_on_conversations(action: str) -> None:
    with pytest.raises(IllegalTransitionError):
        ACTIONS[action](conversation())


def test_streak_limit_counts_the_opening_message() -> None:
    c = conversation()
    for i in range(4):
        c = c.write(f"Message {i}", now=later(i + 1))
    assert c.asker_streak == 5
    with pytest.raises(StreakLimitError):
        c.write("Too many", now=later(9))
    assert c.reply("OK", now=later(10)).write("Again", now=later(11)).asker_streak == 1


@pytest.mark.parametrize(
    ("make", "field"),
    [
        (lambda: question(title="x" * (MAX_TITLE + 1)), "title"),
        (lambda: question(body="x" * (MAX_QUESTION + 1)), "body"),
        (lambda: question(body="   "), "body"),
        (lambda: question(kind=Kind.CONVERSATION, body="x" * (MAX_MESSAGE + 1)), "body"),
        (lambda: question().answer("x" * (MAX_ANSWER + 1), now=T0), "body"),
        (lambda: conversation().write("x" * (MAX_MESSAGE + 1), now=T0), "body"),
        (lambda: conversation().reply("", now=T0), "body"),
        (lambda: conversation(nickname="n" * 41), "nickname"),
    ],
)
def test_lengths(make: Callable[[], Thread], field: str) -> None:
    with pytest.raises(InvalidThreadError) as exc:
        make()
    assert exc.value.field == field


def test_conversation_allows_longer_opening_than_question() -> None:
    assert len(question(kind=Kind.CONVERSATION, body="x" * MAX_MESSAGE).messages[0].body) == MAX_MESSAGE


def test_work_only_on_conversations() -> None:
    assert conversation(work=work()).work == work()
    with pytest.raises(InvalidThreadError) as exc:
        question(work=work())
    assert exc.value.field == "work"


def test_nickname_only_on_conversations() -> None:
    assert conversation(nickname=" Lena ").nickname == "Lena"
    with pytest.raises(InvalidThreadError) as exc:
        question(nickname="Lena")
    assert exc.value.field == "nickname"


def test_show_identity_needs_member_question() -> None:
    assert question(asker_sub=MEMBER, show_identity=True).show_identity
    with pytest.raises(InvalidThreadError):
        question(show_identity=True)
    with pytest.raises(InvalidThreadError):
        conversation(asker_sub=MEMBER, show_identity=True)


def test_follow_up_only_on_questions() -> None:
    with pytest.raises(InvalidThreadError) as exc:
        conversation(follows_id=uuid.uuid7())
    assert exc.value.field == "follows_id"


def test_visibility() -> None:
    assert not in_status(Status.PENDING).is_public
    assert in_status(Status.OPEN).is_public
    assert in_status(Status.ANSWERED).is_public
    assert not in_status(Status.DECLINED).is_public
    c = conversation()
    for t in (c, c.reply("x", now=T0), c.close(now=T0)):
        assert not t.is_public


def test_waiting() -> None:
    assert in_status(Status.OPEN).is_waiting
    assert not in_status(Status.ANSWERED).is_waiting
    c = conversation()
    assert c.is_waiting
    assert not c.reply("x", now=T0).is_waiting


def test_unseen_reply_and_seen() -> None:
    q = question()
    assert not q.has_unseen_reply
    answered = q.answer("A.", now=later(1))
    assert answered.has_unseen_reply
    seen = answered.mark_seen(now=later(2))
    assert not seen.has_unseen_reply
    assert not seen.edit_answer("B.", now=later(3)).has_unseen_reply  # a typo fix is not news


def test_move_to_and_detach() -> None:
    ref = PostRef(post_id=uuid.uuid7(), lang="en", slug="agents", title="Agents")
    moved = question().move_to(ref, now=later(1))
    assert moved.post == ref
    assert moved.move_to(None, now=later(2)).post is None


def test_assign_topic_in_any_status() -> None:
    topic = uuid.uuid7()
    t = question().answer("A", now=later(1)).assign_topic(topic, now=later(2))
    assert (t.topic_id, t.updated_at) == (topic, later(2))
    assert t.assign_topic(None, now=later(3)).topic_id is None
