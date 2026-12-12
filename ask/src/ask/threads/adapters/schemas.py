"""Request and response bodies of the thread routes. Lengths here only bound the payload; the domain applies
the real limits and names the field that breaks one."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from ask.platform.text import InputModel
from ask.threads.application.ports import TopicRef
from ask.threads.domain.thread import Author, Kind, Message, PostRef, Status, Thread
from ask.threads.domain.work import Purpose, WorkDetails

TEXT_CAP = 25_000
SHORT_CAP = 500


class PageOut[T](BaseModel):
    items: list[T]
    next_cursor: str | None = Field(description="Pass as `cursor` for the next page; null on the last page.")


class WorkIn(InputModel):
    purpose: str = Field(max_length=20, description="`hiring` or `freelance`")
    name: str | None = Field(None, max_length=SHORT_CAP)
    company: str | None = Field(None, max_length=SHORT_CAP)
    link: str | None = Field(None, max_length=SHORT_CAP)
    contact: str | None = Field(None, max_length=SHORT_CAP, description="An email address or an http(s) URL")

    def details(self) -> WorkDetails:
        return WorkDetails.create(
            purpose=self.purpose, name=self.name, company=self.company, link=self.link, contact=self.contact
        )


class CreateThreadIn(InputModel):
    kind: Kind
    body: str = Field(max_length=TEXT_CAP)
    title: str | None = Field(None, max_length=SHORT_CAP)
    topic_id: uuid.UUID | None = None
    post_id: uuid.UUID | None = Field(None, description="Content's id of the blog post this is about")
    follows_id: uuid.UUID | None = Field(None, description="The answered public question this follows up")
    nickname: str | None = Field(None, max_length=SHORT_CAP, description="Conversations only")
    show_identity: bool = Field(False, description="Members' public questions: show my GitHub name")
    work: WorkIn | None = Field(None, description="Work conversations: who wants to work with Sayed")
    website: str | None = Field(None, max_length=SHORT_CAP, description="Leave empty.")


class EditThreadIn(InputModel):
    title: str | None = Field(None, max_length=SHORT_CAP)
    body: str = Field(max_length=TEXT_CAP)
    topic_id: uuid.UUID | None = None


class MessageIn(InputModel):
    body: str = Field(max_length=TEXT_CAP)


class MessageOut(BaseModel):
    author: Author
    body: str
    created_at: datetime
    edited_at: datetime | None


class PostOut(BaseModel):
    id: uuid.UUID
    lang: str
    slug: str
    title: str


class TopicOut(BaseModel):
    id: uuid.UUID
    slug: str
    name: str


class WorkOut(BaseModel):
    purpose: Purpose
    name: str | None
    company: str | None
    link: str | None
    contact: str | None


class AskerThreadOut(BaseModel):
    """A thread as its asker sees it: everything they wrote, everything Sayed answered."""

    id: uuid.UUID
    kind: Kind
    status: Status
    title: str | None
    topic: TopicOut | None
    post: PostOut | None
    work: WorkOut | None
    nickname: str | None
    show_identity: bool
    follows_id: uuid.UUID | None
    messages: list[MessageOut]
    created_at: datetime
    updated_at: datetime
    has_unseen_reply: bool


class CreatedOut(BaseModel):
    thread: AskerThreadOut
    return_key: str | None = Field(
        description="Anonymous askers only, shown this once: send it as `X-Ask-Key` to come back."
    )


class AlertsOut(BaseModel):
    unseen: int = Field(description="My threads with an answer or reply I have not seen")


def message_out(m: Message) -> MessageOut:
    return MessageOut(author=m.author, body=m.body, created_at=m.created_at, edited_at=m.edited_at)


def post_out(p: PostRef | None) -> PostOut | None:
    return None if p is None else PostOut(id=p.post_id, lang=p.lang, slug=p.slug, title=p.title)


def work_out(w: WorkDetails | None) -> WorkOut | None:
    if w is None:
        return None
    return WorkOut(purpose=w.purpose, name=w.name, company=w.company, link=w.link, contact=w.contact)


def topic_out(topic_id: uuid.UUID | None, topics: dict[uuid.UUID, TopicRef]) -> TopicOut | None:
    ref = topics.get(topic_id) if topic_id is not None else None
    return TopicOut(id=ref.id, slug=ref.slug, name=ref.name) if ref else None


def asker_thread(t: Thread, topics: dict[uuid.UUID, TopicRef]) -> AskerThreadOut:
    return AskerThreadOut(
        id=t.id,
        kind=t.kind,
        status=t.status,
        title=t.title,
        topic=topic_out(t.topic_id, topics),
        post=post_out(t.post),
        work=work_out(t.work),
        nickname=t.nickname,
        show_identity=t.show_identity,
        follows_id=t.follows_id,
        messages=[message_out(m) for m in t.messages],
        created_at=t.created_at,
        updated_at=t.updated_at,
        has_unseen_reply=t.has_unseen_reply,
    )


# Public read models: what anyone may see. No subs, no IP data, no work blocks, no conversations.


class AnswerOut(BaseModel):
    body: str
    answered_at: datetime
    edited_at: datetime | None


class PublicAskerOut(BaseModel):
    """A member who chose to show their GitHub identity on their public question."""

    name: str | None
    login: str | None
    picture: str | None


class PublicQuestionOut(BaseModel):
    id: uuid.UUID
    status: Status
    title: str | None
    question: str
    answer: AnswerOut | None
    topic: TopicOut | None
    post: PostOut | None
    like_count: int
    asker: PublicAskerOut | None
    follows_id: uuid.UUID | None
    follow_up_count: int
    created_at: datetime


class PublicQuestionDetailOut(PublicQuestionOut):
    follow_ups: list[PublicQuestionOut] = Field(description="Public follow-up questions, oldest first")


class PublicPageOut(PageOut[PublicQuestionOut]):
    total: int = Field(description="How many questions match, across all pages")


class LikeOut(BaseModel):
    liked: bool
    like_count: int


class MyLikesOut(BaseModel):
    liked: list[uuid.UUID] = Field(description="The asked questions I like")


def public_question(
    t: Thread, topics: dict[uuid.UUID, TopicRef], follow_up_count: int = 0
) -> PublicQuestionOut:
    answer = t.answer_message
    shown = t.asker_display if t.show_identity and t.asker_sub is not None else None
    return PublicQuestionOut(
        id=t.id,
        status=t.status,
        title=t.title,
        question=t.question.body,
        answer=AnswerOut(
            body=answer.body, answered_at=t.answered_at or answer.created_at, edited_at=answer.edited_at
        )
        if answer is not None
        else None,
        topic=topic_out(t.topic_id, topics),
        post=post_out(t.post),
        like_count=t.like_count,
        asker=PublicAskerOut(name=shown.name, login=shown.login, picture=shown.picture) if shown else None,
        follows_id=t.follows_id,
        follow_up_count=follow_up_count,
        created_at=t.created_at,
    )


# Admin models: Sayed sees everything about a thread except the asker's address.

EXCERPT = 160


class AdminAskerOut(BaseModel):
    kind: Literal["member", "anonymous"]
    name: str | None
    login: str | None
    picture: str | None
    nickname: str | None


class FollowsOut(BaseModel):
    id: uuid.UUID
    title: str


class AdminThreadSummaryOut(BaseModel):
    id: uuid.UUID
    kind: Kind
    status: Status
    is_work: bool
    work_purpose: Purpose | None
    work_company: str | None
    title: str | None
    excerpt: str = Field(description=f"The first {EXCERPT} characters of the opening message")
    topic: TopicOut | None
    post: PostOut | None
    like_count: int
    waiting: bool = Field(description="Waiting for Sayed")
    message_count: int
    asker: AdminAskerOut
    created_at: datetime
    last_message_at: datetime


class AdminThreadOut(AdminThreadSummaryOut):
    messages: list[MessageOut]
    work: WorkOut | None
    follows: FollowsOut | None
    show_identity: bool
    follows_id: uuid.UUID | None


class InboxCountsOut(BaseModel):
    work: int
    conversations: int
    questions: int


class BodyIn(InputModel):
    body: str = Field(max_length=TEXT_CAP)


class TopicAssignIn(InputModel):
    topic_id: uuid.UUID | None


class PostMoveIn(InputModel):
    post_id: uuid.UUID | None = Field(description="null detaches the thread from its post")


def excerpt(text: str) -> str:
    return text if len(text) <= EXCERPT else text[: EXCERPT - 1].rstrip() + "…"


def admin_asker(t: Thread) -> AdminAskerOut:
    d = t.asker_display
    return AdminAskerOut(
        kind="member" if t.asker_sub is not None else "anonymous",
        name=d.name if d else None,
        login=d.login if d else None,
        picture=d.picture if d else None,
        nickname=t.nickname,
    )


def _summary_fields(t: Thread, topics: dict[uuid.UUID, TopicRef]) -> dict[str, Any]:
    return {
        "id": t.id,
        "kind": t.kind,
        "status": t.status,
        "is_work": t.work is not None,
        "work_purpose": t.work.purpose if t.work else None,
        "work_company": t.work.company if t.work else None,
        "title": t.title,
        "excerpt": excerpt(t.question.body),
        "topic": topic_out(t.topic_id, topics),
        "post": post_out(t.post),
        "like_count": t.like_count,
        "waiting": t.is_waiting,
        "message_count": len(t.messages),
        "asker": admin_asker(t),
        "created_at": t.created_at,
        "last_message_at": t.last_message_at,
    }


def admin_summary(t: Thread, topics: dict[uuid.UUID, TopicRef]) -> AdminThreadSummaryOut:
    return AdminThreadSummaryOut(**_summary_fields(t, topics))


def admin_thread(t: Thread, follows: Thread | None, topics: dict[uuid.UUID, TopicRef]) -> AdminThreadOut:
    return AdminThreadOut(
        **_summary_fields(t, topics),
        messages=[message_out(m) for m in t.messages],
        work=work_out(t.work),
        follows=FollowsOut(id=follows.id, title=follows.title or excerpt(follows.question.body))
        if follows
        else None,
        show_identity=t.show_identity,
        follows_id=t.follows_id,
    )
