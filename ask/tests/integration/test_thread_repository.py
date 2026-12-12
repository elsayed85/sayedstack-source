import uuid
from dataclasses import replace

import pytest
from sqlalchemy import select, text

from ask.platform.db import Database
from ask.platform.pagination import PageRequest
from ask.threads.adapters.repository import PostgresThreadRepository
from ask.threads.adapters.tables import threads
from ask.threads.application.ports import InboxQuery, PublicQuery
from ask.threads.domain.thread import AskerDisplay, PostRef, Status, Thread
from tests.unit.threads.factories import MEMBER, T0, conversation, later, question, work

KEY = b"k" * 32
IP = b"i" * 32
OTHER_IP = b"o" * 32


@pytest.fixture
def repo(db: Database) -> PostgresThreadRepository:
    return PostgresThreadRepository(db)


async def add(db: Database, repo: PostgresThreadRepository, thread: Thread, **kw: bytes | None) -> Thread:
    async with db.transaction():
        await repo.add(thread, return_key_digest=kw.get("key"), ip_hash=kw.get("ip"))
    return thread


async def save(db: Database, repo: PostgresThreadRepository, thread: Thread) -> Thread:
    async with db.transaction():
        await repo.save(thread)
    return thread


def post(title: str = "Agents") -> PostRef:
    return PostRef(post_id=uuid.uuid7(), lang="en", slug="agents", title=title)


async def test_add_and_get_roundtrip_with_messages_work_and_post(
    db: Database, repo: PostgresThreadRepository
) -> None:
    ref = post()
    display = AskerDisplay(name="Ada", login="ada", picture="https://avatars.example/ada")
    c = conversation(work=work(), post=ref, nickname="Lena", asker_sub=MEMBER)
    c = replace(c, asker_display=display).reply("Hello", now=later(1)).write("Thanks", now=later(2))
    await add(db, repo, c, key=KEY, ip=IP)
    async with db.transaction():
        got = await repo.get(c.id)
    assert got == c


async def test_save_updates_status_and_edited_answer(db: Database, repo: PostgresThreadRepository) -> None:
    q = await add(db, repo, question())
    answered = await save(db, repo, q.answer("First", now=later(1)))
    edited = await save(db, repo, answered.edit_answer("Second", now=later(2)))
    async with db.transaction():
        got = await repo.get(q.id)
    assert got == edited
    assert got is not None and got.status is Status.ANSWERED


async def test_get_by_key_finds_only_its_thread(db: Database, repo: PostgresThreadRepository) -> None:
    a = await add(db, repo, question(), key=KEY)
    await add(db, repo, question(), key=b"x" * 32)
    async with db.transaction():
        found = await repo.get_by_key(KEY)
        missing = await repo.get_by_key(b"z" * 32)
    assert found is not None and found.id == a.id
    assert missing is None


async def test_return_key_is_stored_hashed_only(db: Database, repo: PostgresThreadRepository) -> None:
    q = await add(db, repo, question(), key=KEY)
    async with db.transaction():
        row = (await db.connection().execute(select(threads).where(threads.c.id == q.id))).one()
    assert row.return_key_hash == KEY


async def seed_statuses(db: Database, repo: PostgresThreadRepository) -> dict[str, Thread]:
    q = question()
    out = {
        "pending": q,
        "open": question().accept(now=T0),
        "answered": question().answer("A", now=T0),
        "declined": question().decline(now=T0),
        "conversation": conversation(),
        "replied": conversation().reply("R", now=T0),
    }
    for t in out.values():
        await add(db, repo, t)
    return out


async def test_list_public_excludes_conversations_and_pending(
    db: Database, repo: PostgresThreadRepository
) -> None:
    seeded = await seed_statuses(db, repo)
    async with db.transaction():
        page = await repo.list_public(PublicQuery(statuses=(Status.OPEN, Status.ANSWERED)), PageRequest())
        total = await repo.count_public(PublicQuery(statuses=(Status.OPEN, Status.ANSWERED)))
    assert {t.id for t in page.items} == {seeded["open"].id, seeded["answered"].id}
    assert total == 2


async def test_list_public_by_post_ids_answered_only_sorted_by_likes(
    db: Database, repo: PostgresThreadRepository
) -> None:
    en, de = post("English"), post("Deutsch")
    low = await add(db, repo, question(post=en).answer("A", now=T0))
    high = await add(db, repo, question(post=de).answer("B", now=T0))
    await add(db, repo, question(post=en).accept(now=T0))  # open: not under a post
    await add(db, repo, question(post=post()).answer("C", now=T0))  # another post
    async with db.transaction():
        for sub in (uuid.uuid7(), uuid.uuid7()):
            await repo.like(high.id, sub, T0)
        await repo.like(low.id, uuid.uuid7(), T0)
        page = await repo.list_public(
            PublicQuery(post_ids=(en.post_id, de.post_id), statuses=(Status.ANSWERED,), sort="likes"),
            PageRequest(),
        )
    assert [t.id for t in page.items] == [high.id, low.id]
    assert [t.like_count for t in page.items] == [2, 1]


async def test_likes_sort_pages_with_a_cursor(db: Database, repo: PostgresThreadRepository) -> None:
    ids = []
    for i in range(7):
        t = await add(db, repo, question().answer("A", now=later(i)))
        ids.append(t.id)
    async with db.transaction():
        for t_id in ids[:3]:
            await repo.like(t_id, uuid.uuid7(), T0)
        seen: list[uuid.UUID] = []
        request = PageRequest(limit=3)
        while True:
            page = await repo.list_public(PublicQuery(statuses=(Status.ANSWERED,), sort="likes"), request)
            seen += [t.id for t in page.items]
            if page.next_after is None:
                break
            request = PageRequest(limit=3, after=page.next_after)
    assert len(seen) == 7 and set(seen) == set(ids)
    assert set(seen[:3]) == set(ids[:3])


async def test_like_is_idempotent_and_counts(db: Database, repo: PostgresThreadRepository) -> None:
    q = await add(db, repo, question().answer("A", now=T0))
    async with db.transaction():
        assert await repo.like(q.id, MEMBER, T0) is True
        assert await repo.like(q.id, MEMBER, T0) is False
        assert (await repo.get(q.id)).like_count == 1  # type: ignore[union-attr]
        assert await repo.liked(MEMBER, [q.id]) == {q.id}
        assert await repo.unlike(q.id, MEMBER) is True
        assert await repo.unlike(q.id, MEMBER) is False
        assert (await repo.get(q.id)).like_count == 0  # type: ignore[union-attr]


async def test_inbox_tabs_and_counts_waiting_only(db: Database, repo: PostgresThreadRepository) -> None:
    seeded = await seed_statuses(db, repo)
    hiring = await add(db, repo, conversation(work=work()))
    async with db.transaction():
        counts = await repo.inbox_counts()
        work_tab = await repo.inbox(InboxQuery(tab="work"), PageRequest())
        convo_tab = await repo.inbox(InboxQuery(tab="conversations"), PageRequest())
        waiting_q = await repo.inbox(InboxQuery(tab="questions", status="waiting"), PageRequest())
    assert (counts.work, counts.conversations, counts.questions) == (1, 1, 2)
    assert [t.id for t in work_tab.items] == [hiring.id]
    assert {t.id for t in convo_tab.items} == {seeded["conversation"].id, seeded["replied"].id}
    assert {t.id for t in waiting_q.items} == {seeded["pending"].id, seeded["open"].id}


async def test_inbox_filters_about_post_general_and_one_post(
    db: Database, repo: PostgresThreadRepository
) -> None:
    ref = post()
    about = await add(db, repo, question(post=ref))
    general = await add(db, repo, question())
    await add(db, repo, question(post=post()))
    async with db.transaction():
        on_post = await repo.inbox(InboxQuery(tab="questions", about="post"), PageRequest())
        gen = await repo.inbox(InboxQuery(tab="questions", about="general"), PageRequest())
        one = await repo.inbox(InboxQuery(tab="questions", post_id=ref.post_id), PageRequest())
    assert general.id not in {t.id for t in on_post.items} and len(on_post.items) == 2
    assert [t.id for t in gen.items] == [general.id]
    assert [t.id for t in one.items] == [about.id]


async def test_inbox_search_matches_title_and_message_body(
    db: Database, repo: PostgresThreadRepository
) -> None:
    by_title = await add(db, repo, question(title="Rust or Go?"))
    convo = conversation().reply("ok", now=T0).write("Also, what about RUST async?", now=later(1))
    by_body = await add(db, repo, convo)
    await add(db, repo, question(body="Python typing"))
    literal = await add(db, repo, question(body="100% sure?"))
    async with db.transaction():
        rust = await repo.inbox(InboxQuery(tab="questions", q="rust"), PageRequest())
        rust_c = await repo.inbox(InboxQuery(tab="conversations", q="rust"), PageRequest())
        percent = await repo.inbox(InboxQuery(tab="questions", q="0%"), PageRequest())
    assert [t.id for t in rust.items] == [by_title.id]
    assert [t.id for t in rust_c.items] == [by_body.id]
    assert [t.id for t in percent.items] == [literal.id]


async def test_inbox_sorts(db: Database, repo: PostgresThreadRepository) -> None:
    old = await add(db, repo, question(now=T0))
    new = await add(db, repo, question(now=later(10)))
    async with db.transaction():
        await repo.like(old.id, MEMBER, T0)
        age = await repo.inbox(InboxQuery(tab="questions", sort="age"), PageRequest())
        activity = await repo.inbox(InboxQuery(tab="questions", sort="activity"), PageRequest())
        likes = await repo.inbox(InboxQuery(tab="questions", sort="likes"), PageRequest())
    assert [t.id for t in age.items] == [old.id, new.id]
    assert [t.id for t in activity.items] == [new.id, old.id]
    assert [t.id for t in likes.items] == [old.id, new.id]


async def test_pending_count_by_sub_and_by_ip_for_anonymous_only(
    db: Database, repo: PostgresThreadRepository
) -> None:
    await add(db, repo, question(asker_sub=MEMBER), ip=IP)
    await add(db, repo, question(asker_sub=MEMBER).accept(now=T0), ip=IP)  # not pending
    await add(db, repo, question(), ip=IP)
    await add(db, repo, question(), ip=IP)
    await add(db, repo, conversation(), ip=IP)  # conversations are not "pending questions"
    await add(db, repo, question(), ip=OTHER_IP)
    async with db.transaction():
        assert await repo.pending_count(sub=MEMBER, ip_hash=None) == 1
        assert await repo.pending_count(sub=None, ip_hash=IP) == 2


async def test_mine_unseen_claim_and_follow_ups(db: Database, repo: PostgresThreadRepository) -> None:
    mine = await add(db, repo, question(asker_sub=MEMBER).answer("A", now=later(1)))
    await add(db, repo, question(asker_sub=uuid.uuid7()))
    anon = await add(db, repo, conversation(), key=KEY)
    follow = await add(db, repo, question(follows_id=mine.id).answer("B", now=later(2)))
    await add(db, repo, question(follows_id=mine.id))  # pending: not public
    async with db.transaction():
        assert [t.id for t in (await repo.list_mine(MEMBER, PageRequest())).items] == [mine.id]
        assert await repo.unseen_count(MEMBER) == 1
        await repo.save(mine.mark_seen(now=later(3)))
        assert await repo.unseen_count(MEMBER) == 0
        await repo.claim(anon.id, MEMBER, AskerDisplay(name="Ada", login="ada", picture=None))
        assert await repo.get_by_key(KEY) is None
        assert {t.id for t in (await repo.list_mine(MEMBER, PageRequest())).items} == {mine.id, anon.id}
        assert [t.id for t in await repo.follow_ups(mine.id)] == [follow.id]
        assert await repo.follow_up_counts([mine.id, follow.id]) == {mine.id: 1}


async def test_delete_cascades_messages_and_likes(db: Database, repo: PostgresThreadRepository) -> None:
    q = await add(db, repo, question().answer("A", now=T0), ip=IP)
    async with db.transaction():
        await repo.like(q.id, MEMBER, T0)
        assert await repo.ip_hash_of(q.id) == IP
        assert await repo.delete(q.id) is True
        assert await repo.delete(q.id) is False
        left = (await db.connection().execute(text("select count(*) from messages"))).scalar_one()
        likes = (await db.connection().execute(text("select count(*) from likes"))).scalar_one()
    assert (left, likes) == (0, 0)


async def test_kinds_and_statuses_are_checked_by_the_database(
    db: Database, repo: PostgresThreadRepository
) -> None:
    q = await add(db, repo, question())
    with pytest.raises(Exception, match="ck_threads"):
        async with db.transaction():
            await db.connection().execute(threads.update().where(threads.c.id == q.id).values(status="weird"))
