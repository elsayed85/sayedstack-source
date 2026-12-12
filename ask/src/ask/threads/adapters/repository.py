"""PostgreSQL storage of threads, messages and likes (SQLAlchemy Core)."""

import uuid
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import asdict
from datetime import datetime
from typing import Any

from sqlalchemy import Row, Select, and_, delete, exists, func, insert, or_, select, tuple_, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError

from ask.platform.db import Database
from ask.platform.pagination import InvalidCursorError, Page, PageRequest
from ask.threads.adapters.tables import likes, messages, threads
from ask.threads.application.errors import UnknownTopicError
from ask.threads.application.ports import InboxCounts, InboxQuery, PublicQuery
from ask.threads.domain.errors import InvalidThreadError
from ask.threads.domain.thread import (
    WAITING_STATUSES,
    AskerDisplay,
    Author,
    Kind,
    Message,
    PostRef,
    Status,
    Thread,
)
from ask.threads.domain.work import WorkDetails

# Each sort: the columns of its keyset and whether it runs newest/biggest first.
_SORTS: dict[str, tuple[tuple[Any, ...], bool]] = {
    "newest": ((threads.c.last_message_at, threads.c.id), True),
    "activity": ((threads.c.last_message_at, threads.c.id), True),
    "age": ((threads.c.created_at, threads.c.id), False),
    "likes": ((threads.c.like_count, threads.c.id), True),
}


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _cursor_values(row_values: tuple[Any, ...]) -> dict[str, Any]:
    first, thread_id = row_values
    value = first.isoformat() if isinstance(first, datetime) else first
    return {"v": value, "id": str(thread_id)}


def _decode_after(after: dict[str, Any], sort: str) -> tuple[Any, uuid.UUID]:
    try:
        raw, raw_id = after["v"], after["id"]
        if not isinstance(raw_id, str):
            raise TypeError
        thread_id = uuid.UUID(raw_id)
        if sort == "likes":
            if isinstance(raw, bool) or not isinstance(raw, int) or not 0 <= raw <= 2**31 - 1:
                raise TypeError
            return raw, thread_id
        return datetime.fromisoformat(raw), thread_id
    except (KeyError, TypeError, ValueError, AttributeError) as exc:
        raise InvalidCursorError("invalid cursor") from exc


def _display(raw: dict[str, Any] | None) -> AskerDisplay | None:
    return AskerDisplay(**raw) if raw else None


def _post(row: Row[Any]) -> PostRef | None:
    if row.post_id is None or row.post_snapshot is None:
        return None
    snap = row.post_snapshot
    return PostRef(post_id=row.post_id, lang=snap["lang"], slug=snap["slug"], title=snap["title"])


class PostgresThreadRepository:
    def __init__(self, db: Database) -> None:
        self._db = db

    # --- loading

    async def _load(self, rows: Sequence[Row[Any]]) -> list[Thread]:
        if not rows:
            return []
        ids = [r.id for r in rows]
        found = await self._db.connection().execute(
            select(messages)
            .where(messages.c.thread_id.in_(ids))
            .order_by(messages.c.created_at, messages.c.id)
        )
        by_thread: dict[uuid.UUID, list[Message]] = defaultdict(list)
        for m in found:
            by_thread[m.thread_id].append(Message(m.id, Author(m.author), m.body, m.created_at, m.edited_at))
        return [self._thread(r, tuple(by_thread[r.id])) for r in rows]

    @staticmethod
    def _thread(r: Row[Any], msgs: tuple[Message, ...]) -> Thread:
        return Thread(
            id=r.id,
            kind=Kind(r.kind),
            status=Status(r.status),
            title=r.title,
            topic_id=r.topic_id,
            asker_sub=r.asker_sub,
            nickname=r.nickname,
            show_identity=r.show_identity,
            post=_post(r),
            work=WorkDetails(**r.work) if r.work else None,
            follows_id=r.follows_id,
            messages=msgs,
            like_count=r.like_count,
            asker_streak=r.asker_streak,
            created_at=r.created_at,
            updated_at=r.updated_at,
            last_message_at=r.last_message_at,
            answered_at=r.answered_at,
            asker_seen_at=r.asker_seen_at,
            asker_display=_display(r.asker_display),
        )

    async def _one(self, query: Select[Any]) -> Thread | None:
        row = (await self._db.connection().execute(query)).first()
        return (await self._load([row]))[0] if row else None

    async def _page(self, query: Select[Any], sort: str, page: PageRequest) -> Page[Thread]:
        columns, descending = _SORTS[sort]
        if page.after is not None:
            key = tuple_(*columns)
            values = tuple_(*_decode_after(page.after, sort))
            query = query.where(key < values if descending else key > values)
        order = [c.desc() if descending else c.asc() for c in columns]
        rows = (await self._db.connection().execute(query.order_by(*order).limit(page.limit + 1))).all()
        items = await self._load(rows[: page.limit])
        next_after = None
        if len(rows) > page.limit:
            last = rows[page.limit - 1]
            next_after = _cursor_values(tuple(getattr(last, c.name) for c in columns))
        return Page(items=items, next_after=next_after)

    # --- writing

    @staticmethod
    def _fields(t: Thread) -> dict[str, Any]:
        return {
            "kind": t.kind.value,
            "status": t.status.value,
            "title": t.title,
            "topic_id": t.topic_id,
            "asker_sub": t.asker_sub,
            "nickname": t.nickname,
            "show_identity": t.show_identity,
            "asker_display": asdict(t.asker_display) if t.asker_display else None,
            "post_id": t.post.post_id if t.post else None,
            "post_snapshot": {"lang": t.post.lang, "slug": t.post.slug, "title": t.post.title}
            if t.post
            else None,
            "work": asdict(t.work) if t.work else None,
            "follows_id": t.follows_id,
            "like_count": t.like_count,
            "asker_streak": t.asker_streak,
            "created_at": t.created_at,
            "updated_at": t.updated_at,
            "last_message_at": t.last_message_at,
            "answered_at": t.answered_at,
            "asker_seen_at": t.asker_seen_at,
        }

    async def _write_messages(self, t: Thread) -> None:
        rows = [
            {
                "id": m.id,
                "thread_id": t.id,
                "author": m.author.value,
                "body": m.body,
                "created_at": m.created_at,
                "edited_at": m.edited_at,
            }
            for m in t.messages
        ]
        stmt = pg_insert(messages).values(rows)
        stmt = stmt.on_conflict_do_update(
            index_elements=[messages.c.id],
            set_={"body": stmt.excluded.body, "edited_at": stmt.excluded.edited_at},
        )
        await self._db.connection().execute(stmt)

    async def _execute(self, stmt: Any) -> None:
        """A thread write; a topic or parent deleted after the check answers as the check would."""
        try:
            await self._db.connection().execute(stmt)
        except IntegrityError as exc:
            if "fk_threads_topic_id_topics" in str(exc.orig):
                raise UnknownTopicError from exc
            if "fk_threads_follows_id_threads" in str(exc.orig):
                raise InvalidThreadError("follows_id", "must be an answered public question") from exc
            raise

    async def add(self, thread: Thread, *, return_key_digest: bytes | None, ip_hash: bytes | None) -> None:
        await self._execute(
            insert(threads).values(
                id=thread.id, return_key_hash=return_key_digest, ip_hash=ip_hash, **self._fields(thread)
            )
        )
        await self._write_messages(thread)

    async def save(self, thread: Thread) -> None:
        fields = self._fields(thread)
        fields.pop("like_count")  # likes change it through like()/unlike() only
        await self._execute(update(threads).where(threads.c.id == thread.id).values(**fields))
        await self._write_messages(thread)

    async def delete(self, thread_id: uuid.UUID) -> bool:
        result = await self._db.connection().execute(delete(threads).where(threads.c.id == thread_id))
        return result.rowcount > 0

    async def claim(self, thread_id: uuid.UUID, sub: uuid.UUID, display: AskerDisplay | None) -> None:
        await self._db.connection().execute(
            update(threads)
            .where(threads.c.id == thread_id)
            .values(asker_sub=sub, return_key_hash=None, asker_display=asdict(display) if display else None)
        )

    # --- reading

    async def get(self, thread_id: uuid.UUID, *, for_update: bool = False) -> Thread | None:
        query = select(threads).where(threads.c.id == thread_id)
        return await self._one(query.with_for_update() if for_update else query)

    async def get_by_key(self, digest: bytes) -> Thread | None:
        return await self._one(select(threads).where(threads.c.return_key_hash == digest))

    async def ip_hash_of(self, thread_id: uuid.UUID) -> bytes | None:
        value = await self._db.connection().scalar(select(threads.c.ip_hash).where(threads.c.id == thread_id))
        return bytes(value) if value is not None else None

    @staticmethod
    def _public_where(query: PublicQuery) -> list[Any]:
        statuses = [s.value for s in query.statuses if s in (Status.OPEN, Status.ANSWERED)]
        where = [threads.c.kind == Kind.QUESTION.value, threads.c.status.in_(statuses)]
        if query.topic_id is not None:
            where.append(threads.c.topic_id == query.topic_id)
        if query.post_ids:
            where.append(threads.c.post_id.in_(query.post_ids))
        return where

    async def list_public(self, query: PublicQuery, page: PageRequest) -> Page[Thread]:
        return await self._page(select(threads).where(*self._public_where(query)), query.sort, page)

    async def count_public(self, query: PublicQuery) -> int:
        stmt = select(func.count()).select_from(threads).where(*self._public_where(query))
        return int(await self._db.connection().scalar(stmt) or 0)

    async def follow_ups(self, thread_id: uuid.UUID) -> list[Thread]:
        rows = (
            await self._db.connection().execute(
                select(threads)
                .where(
                    threads.c.follows_id == thread_id,
                    *self._public_where(PublicQuery(statuses=(Status.OPEN, Status.ANSWERED))),
                )
                .order_by(threads.c.created_at, threads.c.id)
            )
        ).all()
        return await self._load(rows)

    async def follow_up_counts(self, thread_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
        if not thread_ids:
            return {}
        rows = await self._db.connection().execute(
            select(threads.c.follows_id, func.count())
            .where(
                threads.c.follows_id.in_(thread_ids),
                *self._public_where(PublicQuery(statuses=(Status.OPEN, Status.ANSWERED))),
            )
            .group_by(threads.c.follows_id)
        )
        return {r[0]: int(r[1]) for r in rows}

    async def answered_counts_by_topic(self) -> dict[uuid.UUID, int]:
        rows = await self._db.connection().execute(
            select(threads.c.topic_id, func.count())
            .where(*self._public_where(PublicQuery()), threads.c.topic_id.is_not(None))
            .group_by(threads.c.topic_id)
        )
        return {r[0]: int(r[1]) for r in rows}

    async def list_mine(self, sub: uuid.UUID, page: PageRequest) -> Page[Thread]:
        return await self._page(select(threads).where(threads.c.asker_sub == sub), "activity", page)

    async def unseen_count(self, sub: uuid.UUID) -> int:
        latest_owner = (
            select(func.max(messages.c.created_at))
            .where(messages.c.thread_id == threads.c.id, messages.c.author == Author.OWNER.value)
            .scalar_subquery()
        )
        stmt = (
            select(func.count())
            .select_from(threads)
            .where(
                threads.c.asker_sub == sub,
                latest_owner.is_not(None),
                or_(threads.c.asker_seen_at.is_(None), latest_owner > threads.c.asker_seen_at),
            )
        )
        return int(await self._db.connection().scalar(stmt) or 0)

    @staticmethod
    def _tab_where(tab: str) -> Any:
        match tab:
            case "work":
                return and_(threads.c.kind == Kind.CONVERSATION.value, threads.c.work.is_not(None))
            case "conversations":
                return and_(threads.c.kind == Kind.CONVERSATION.value, threads.c.work.is_(None))
            case _:
                return threads.c.kind == Kind.QUESTION.value

    async def inbox(self, query: InboxQuery, page: PageRequest) -> Page[Thread]:
        where = [self._tab_where(query.tab)]
        if query.status == "waiting":
            where.append(threads.c.status.in_([s.value for s in WAITING_STATUSES]))
        elif query.status is not None:
            where.append(threads.c.status == query.status.value)
        if query.post_id is not None:
            where.append(threads.c.post_id == query.post_id)
        if query.about == "post":
            where.append(threads.c.post_id.is_not(None))
        elif query.about == "general":
            where.append(threads.c.post_id.is_(None))
        if query.topic_id is not None:
            where.append(threads.c.topic_id == query.topic_id)
        if query.q:
            pattern = f"%{_escape_like(query.q.strip())}%"
            in_body = exists().where(
                messages.c.thread_id == threads.c.id, messages.c.body.ilike(pattern, escape="\\")
            )
            where.append(or_(threads.c.title.ilike(pattern, escape="\\"), in_body))
        return await self._page(select(threads).where(*where), query.sort, page)

    async def inbox_counts(self) -> InboxCounts:
        waiting = threads.c.status.in_([s.value for s in WAITING_STATUSES])

        def count(tab: str) -> Any:
            return func.count().filter(and_(waiting, self._tab_where(tab)))

        row = (
            await self._db.connection().execute(
                select(count("work"), count("conversations"), count("questions")).select_from(threads)
            )
        ).one()
        return InboxCounts(work=int(row[0]), conversations=int(row[1]), questions=int(row[2]))

    async def pending_count(self, *, sub: uuid.UUID | None, ip_hash: bytes | None) -> int:
        where = [threads.c.kind == Kind.QUESTION.value, threads.c.status == Status.PENDING.value]
        if sub is not None:
            where.append(threads.c.asker_sub == sub)
        elif ip_hash is not None:
            where += [threads.c.asker_sub.is_(None), threads.c.ip_hash == ip_hash]
        else:
            return 0
        stmt = select(func.count()).select_from(threads).where(*where)
        return int(await self._db.connection().scalar(stmt) or 0)

    # --- likes

    async def like(self, thread_id: uuid.UUID, sub: uuid.UUID, now: datetime) -> bool:
        stmt = (
            pg_insert(likes)
            .values(thread_id=thread_id, sub=sub, created_at=now)
            .on_conflict_do_nothing()
            .returning(likes.c.sub)
        )
        added = (await self._db.connection().execute(stmt)).first() is not None
        if added:
            await self._db.connection().execute(
                update(threads).where(threads.c.id == thread_id).values(like_count=threads.c.like_count + 1)
            )
        return added

    async def unlike(self, thread_id: uuid.UUID, sub: uuid.UUID) -> bool:
        stmt = delete(likes).where(likes.c.thread_id == thread_id, likes.c.sub == sub).returning(likes.c.sub)
        removed = (await self._db.connection().execute(stmt)).first() is not None
        if removed:
            await self._db.connection().execute(
                update(threads).where(threads.c.id == thread_id).values(like_count=threads.c.like_count - 1)
            )
        return removed

    async def liked(self, sub: uuid.UUID, thread_ids: list[uuid.UUID]) -> set[uuid.UUID]:
        if not thread_ids:
            return set()
        rows = await self._db.connection().execute(
            select(likes.c.thread_id).where(likes.c.sub == sub, likes.c.thread_id.in_(thread_ids))
        )
        return {r[0] for r in rows}

    # --- privacy

    async def all_of(self, sub: uuid.UUID) -> list[Thread]:
        rows = (
            await self._db.connection().execute(
                select(threads).where(threads.c.asker_sub == sub).order_by(threads.c.created_at, threads.c.id)
            )
        ).all()
        return await self._load(rows)

    async def likes_of(self, sub: uuid.UUID) -> list[tuple[uuid.UUID, datetime]]:
        rows = await self._db.connection().execute(
            select(likes.c.thread_id, likes.c.created_at)
            .where(likes.c.sub == sub)
            .order_by(likes.c.created_at)
        )
        return [(r[0], r[1]) for r in rows]

    async def delete_member(self, sub: uuid.UUID) -> None:
        """The member's threads and likes go; like counts of the threads they liked follow."""
        conn = self._db.connection()
        removed = await conn.execute(delete(likes).where(likes.c.sub == sub).returning(likes.c.thread_id))
        liked = [r[0] for r in removed]
        if liked:  # recount, so a racing unlike can never take the same like off twice
            recount = (
                select(func.count())
                .select_from(likes)
                .where(likes.c.thread_id == threads.c.id)
                .scalar_subquery()
            )
            await conn.execute(update(threads).where(threads.c.id.in_(liked)).values(like_count=recount))
        await conn.execute(delete(threads).where(threads.c.asker_sub == sub))

    async def clear_ip_hashes(self, before: datetime) -> int:
        result = await self._db.connection().execute(
            update(threads)
            .where(threads.c.ip_hash.is_not(None), threads.c.created_at < before)
            .values(ip_hash=None)
        )
        return int(result.rowcount or 0)

    async def delete_idle_anonymous_conversations(self, before: datetime) -> int:
        result = await self._db.connection().execute(
            delete(threads).where(
                threads.c.kind == Kind.CONVERSATION.value,
                threads.c.asker_sub.is_(None),
                threads.c.last_message_at < before,
            )
        )
        return int(result.rowcount or 0)
