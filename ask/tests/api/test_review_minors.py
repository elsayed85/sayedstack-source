"""Minor findings from the whole-service review."""

import uuid

import pytest
from sqlalchemy import text

from ask.platform.pagination import encode_cursor
from ask.threads.adapters.repository import PostgresThreadRepository
from ask.threads.application.errors import UnknownTopicError
from ask.threads.domain.errors import InvalidThreadError
from tests.support.api import Api
from tests.unit.threads.factories import question


@pytest.mark.parametrize(
    ("sort", "after"),
    [
        ("newest", {"v": "2026-01-01T00:00:00+00:00", "id": 5}),
        ("newest", {"v": 7, "id": str(uuid.uuid7())}),
        ("likes", {"v": 10**30, "id": str(uuid.uuid7())}),
        ("likes", {"v": True, "id": str(uuid.uuid7())}),
        ("likes", {"v": -1, "id": str(uuid.uuid7())}),
    ],
)
async def test_crafted_cursor_is_400(api: Api, sort: str, after: dict[str, object]) -> None:
    res = await api.client.get("/ask/v1/questions", params={"sort": sort, "cursor": encode_cursor(after)})
    assert res.status_code == 400, res.text


async def test_editing_an_answer_does_not_relight_the_unseen_dot(api: Api) -> None:
    created = await api.ask(headers=api.member())
    thread_id = created["thread"]["id"]
    await api.client.post(
        f"/ask/v1/admin/threads/{thread_id}/answer", json={"body": "A"}, headers=api.admin()
    )
    api.clock.advance(minutes=1)
    await api.client.post(f"/ask/v1/threads/{thread_id}/seen", headers=api.member())
    api.clock.advance(minutes=1)
    await api.client.put(
        f"/ask/v1/admin/threads/{thread_id}/answer", json={"body": "A, fixed"}, headers=api.admin()
    )
    assert (await api.client.get("/ask/v1/me/alerts", headers=api.member())).json() == {"unseen": 0}
    view = (await api.client.get(f"/ask/v1/threads/{thread_id}", headers=api.member())).json()
    assert view["has_unseen_reply"] is False


async def test_honeypot_for_a_member_returns_no_key(api: Api) -> None:
    body = {"kind": "question", "body": "Spam", "website": "x"}
    res = await api.client.post("/ask/v1/threads", json=body, headers=api.member())
    assert res.status_code == 201
    assert res.json()["return_key"] is None


async def test_foreign_key_races_map_to_422_errors(api: Api) -> None:
    repo = PostgresThreadRepository(api.db)
    with pytest.raises(UnknownTopicError):
        async with api.db.transaction():
            await repo.add(question(topic_id=uuid.uuid7()), return_key_digest=None, ip_hash=None)
    with pytest.raises(InvalidThreadError) as exc:
        async with api.db.transaction():
            await repo.add(question(follows_id=uuid.uuid7()), return_key_digest=None, ip_hash=None)
    assert exc.value.field == "follows_id"


async def test_member_deletion_recounts_likes(api: Api) -> None:
    created = await api.ask()
    thread_id = created["thread"]["id"]
    await api.owner(thread_id, lambda t: t.answer("A", now=api.clock.now()))
    await api.client.put(f"/ask/v1/questions/{thread_id}/like", headers=api.member())
    async with (
        api.db.transaction()
    ):  # a count that drifted (e.g. a racing unlike) is repaired, not decremented
        await api.db.connection().execute(text("update threads set like_count = 5"))
    await api.client.post(
        "/internal/v1/user-deletions",
        json={"sub": "0193f3c4-0000-7000-8000-000000000002"},
        headers=api.internal(),
    )
    assert (await api.client.get(f"/ask/v1/questions/{thread_id}")).json()["like_count"] == 0
