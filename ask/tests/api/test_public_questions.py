"""The public wall and post pages read answered public questions (ADR 0019)."""

from typing import Any

from tests.support.api import Api

Q = "/ask/v1/questions"
MEMBER_B = "0193f3c4-0000-7000-8000-0000000000bb"


async def answered(api: Api, body: str = "A question", **extra: Any) -> str:
    created = await api.ask(body=body, **extra)
    thread_id: str = created["thread"]["id"]
    await api.owner(thread_id, lambda t: t.answer(f"Answer to {body}", now=api.clock.now()))
    api.clock.advance(seconds=1)
    return thread_id


async def test_public_list_never_shows_conversations_or_pending(api: Api) -> None:
    shown = await answered(api)
    await api.ask(body="Still pending")
    await api.ask(kind="conversation", body="Private")
    opened = await api.ask(body="Accepted, not answered")
    await api.owner(opened["thread"]["id"], lambda t: t.accept(now=api.clock.now()))

    res = (await api.client.get(Q)).json()
    assert [q["id"] for q in res["items"]] == [shown]
    assert res["total"] == 1
    item = res["items"][0]
    assert item["question"] == "A question"
    assert item["answer"]["body"] == "Answer to A question"
    both = (await api.client.get(Q, params={"status": "public"})).json()
    assert {q["id"] for q in both["items"]} == {shown, opened["thread"]["id"]}
    assert (await api.client.get(Q, params={"status": "open"})).json()["items"][0]["answer"] is None


async def test_post_ids_return_answered_only_across_translation_group(api: Api) -> None:
    en = api.content.publish(title="Boundaries", lang="en", slug="boundaries")
    de = api.content.publish(title="Grenzen", lang="de", slug="grenzen")
    a = await answered(api, "About en", post_id=en)
    b = await answered(api, "About de", post_id=de)
    await api.ask(body="Open on en", post_id=en)
    await answered(api, "General")
    res = (await api.client.get(Q, params=[("post_id", en), ("post_id", de)])).json()
    assert {q["id"] for q in res["items"]} == {a, b}
    assert res["total"] == 2
    by_id = {q["id"]: q for q in res["items"]}
    assert by_id[b]["post"] == {"id": de, "lang": "de", "slug": "grenzen", "title": "Grenzen"}


async def test_post_id_list_limit(api: Api) -> None:
    ids = [api.content.publish(slug=f"p{i}") for i in range(11)]
    assert (await api.client.get(Q, params=[("post_id", i) for i in ids])).status_code == 422
    assert (await api.client.get(Q, params=[("post_id", i) for i in ids[:10]])).status_code == 200
    assert (await api.client.get(Q, params={"post_id": "x"})).status_code == 422


async def test_sort_likes_then_cursor_pages(api: Api) -> None:
    ids = [await answered(api, f"Q{i}") for i in range(25)]
    member = {"Authorization": f"Bearer {api.tokens.member(sub=MEMBER_B)}"}
    for thread_id in ids[:3]:
        assert (await api.client.put(f"{Q}/{thread_id}/like", headers=member)).status_code == 200
    seen: list[str] = []
    cursor = None
    for _ in range(3):
        params: dict[str, Any] = {"sort": "likes", "limit": 10}
        if cursor:
            params["cursor"] = cursor
        page = (await api.client.get(Q, params=params)).json()
        seen += [q["id"] for q in page["items"]]
        cursor = page["next_cursor"]
    assert cursor is None
    assert len(seen) == 25 == len(set(seen))
    assert set(seen[:3]) == set(ids[:3])


async def test_newest_first_by_default(api: Api) -> None:
    first = await answered(api, "First")
    second = await answered(api, "Second")
    assert [q["id"] for q in (await api.client.get(Q)).json()["items"]] == [second, first]


async def test_detail_404_for_conversation_and_pending(api: Api) -> None:
    pending = await api.ask()
    conversation = await api.ask(kind="conversation", body="Private")
    for created in (pending, conversation):
        res = await api.client.get(f"{Q}/{created['thread']['id']}")
        assert res.status_code == 404
        assert res.json()["type"].endswith("thread-not-found")
    shown = await answered(api)
    assert (await api.client.get(f"{Q}/{shown}")).json()["id"] == shown


async def test_follow_ups_public_only(api: Api) -> None:
    parent = await answered(api, "Parent")
    public = await answered(api, "Public follow-up", follows_id=parent)
    await api.ask(body="Pending follow-up", follows_id=parent)
    detail = (await api.client.get(f"{Q}/{parent}")).json()
    assert [f["id"] for f in detail["follow_ups"]] == [public]
    listed = {q["id"]: q for q in (await api.client.get(Q)).json()["items"]}
    assert listed[parent]["follow_up_count"] == 1
    assert listed[public]["follows_id"] == parent


async def test_anonymous_asker_shown_as_null_member_opt_in_shows_identity(api: Api) -> None:
    anonymous = await answered(api, "Anonymous")
    hidden = await answered(api, "Member, hidden", headers=api.member())
    shown = await answered(api, "Member, shown", headers=api.member(), show_identity=True)
    items = {q["id"]: q for q in (await api.client.get(Q)).json()["items"]}
    assert items[anonymous]["asker"] is None
    assert items[hidden]["asker"] is None
    assert items[shown]["asker"]["login"]
    assert "sub" not in items[shown]["asker"]
