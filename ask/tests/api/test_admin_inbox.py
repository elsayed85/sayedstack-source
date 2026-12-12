"""Sayed's inbox: tabs, waiting counts, filters, search and sorting (ask:admin)."""

from typing import Any

from tests.support.api import Api

A = "/ask/v1/admin"
WORK = {"purpose": "hiring", "company": "Acme", "contact": "hr@acme.example"}


async def inbox(api: Api, **params: Any) -> list[dict[str, Any]]:
    res = await api.client.get(f"{A}/threads", params=params, headers=api.admin())
    assert res.status_code == 200, res.text
    items: list[dict[str, Any]] = res.json()["items"]
    return items


async def test_tabs_and_counts(api: Api) -> None:
    work = await api.ask(kind="conversation", body="Hiring", work=WORK)
    chat = await api.ask(kind="conversation", body="Hello", nickname="Lena")
    replied = await api.ask(kind="conversation", body="Answered chat")
    pending = await api.ask(body="Pending question")
    answered = await api.ask(body="Answered question")
    await api.client.post(
        f"{A}/threads/{replied['thread']['id']}/messages", json={"body": "Hi"}, headers=api.admin()
    )
    await api.client.post(
        f"{A}/threads/{answered['thread']['id']}/answer", json={"body": "A"}, headers=api.admin()
    )

    assert [t["id"] for t in await inbox(api, tab="work")] == [work["thread"]["id"]]
    assert {t["id"] for t in await inbox(api, tab="conversations")} == {
        chat["thread"]["id"],
        replied["thread"]["id"],
    }
    assert {t["id"] for t in await inbox(api, tab="questions")} == {
        pending["thread"]["id"],
        answered["thread"]["id"],
    }
    waiting = await inbox(api, tab="conversations", status="waiting")
    assert [t["id"] for t in waiting] == [chat["thread"]["id"]]

    counts = (await api.client.get(f"{A}/counts", headers=api.admin())).json()
    assert counts == {"work": 1, "conversations": 1, "questions": 1}

    summary = (await inbox(api, tab="work"))[0]
    assert summary["is_work"] is True
    assert (summary["work_purpose"], summary["work_company"]) == ("hiring", "Acme")
    assert summary["asker"] == {
        "kind": "anonymous",
        "name": None,
        "login": None,
        "picture": None,
        "nickname": None,
    }
    assert summary["waiting"] is True
    lena = next(t for t in await inbox(api, tab="conversations") if t["id"] == chat["thread"]["id"])
    assert lena["asker"]["nickname"] == "Lena"
    assert lena["excerpt"] == "Hello"


async def test_member_identity_always_shown_to_sayed(api: Api) -> None:
    await api.ask(headers=api.member(), body="Hidden from the public")
    summary = (await inbox(api, tab="questions"))[0]
    assert summary["asker"]["kind"] == "member"
    assert summary["asker"]["login"]


async def test_filters_about_post_general_and_one_post(api: Api) -> None:
    p1, p2 = api.content.publish(slug="one"), api.content.publish(slug="two")
    a = await api.ask(post_id=p1, body="About one")
    b = await api.ask(post_id=p2, body="About two")
    general = await api.ask(body="General")
    assert {t["id"] for t in await inbox(api, about="post")} == {a["thread"]["id"], b["thread"]["id"]}
    assert [t["id"] for t in await inbox(api, about="general")] == [general["thread"]["id"]]
    one = await inbox(api, post_id=p1)
    assert [t["id"] for t in one] == [a["thread"]["id"]]
    assert one[0]["post"]["slug"] == "one"


async def test_search(api: Api) -> None:
    hit = await api.ask(body="How do you test 100%_coverage claims?")
    await api.ask(body="Something else")
    assert [t["id"] for t in await inbox(api, q="100%_cov")] == [hit["thread"]["id"]]
    assert await inbox(api, q="nothing like this") == []


async def test_sort_likes(api: Api) -> None:
    low = await api.ask(body="Low")
    high = await api.ask(body="High")
    for created in (low, high):
        await api.client.post(
            f"{A}/threads/{created['thread']['id']}/answer", json={"body": "A"}, headers=api.admin()
        )
    await api.client.put(f"/ask/v1/questions/{high['thread']['id']}/like", headers=api.member())
    assert [t["id"] for t in await inbox(api, sort="likes")] == [high["thread"]["id"], low["thread"]["id"]]


async def test_detail_has_messages_work_and_follows(api: Api) -> None:
    parent = await api.ask(body="Parent", title="The parent")
    await api.client.post(
        f"{A}/threads/{parent['thread']['id']}/answer", json={"body": "A"}, headers=api.admin()
    )
    child = await api.ask(body="Child", follows_id=parent["thread"]["id"])
    detail = (await api.client.get(f"{A}/threads/{child['thread']['id']}", headers=api.admin())).json()
    assert detail["follows"] == {"id": parent["thread"]["id"], "title": "The parent"}
    assert [m["body"] for m in detail["messages"]] == ["Child"]
    work = await api.ask(kind="conversation", body="Hiring", work=WORK)
    detail = (await api.client.get(f"{A}/threads/{work['thread']['id']}", headers=api.admin())).json()
    assert detail["work"]["contact"] == "hr@acme.example"
    assert (
        await api.client.get(f"{A}/threads/0193f3c4-0000-7000-8000-0000000000ff", headers=api.admin())
    ).status_code == 404


async def test_bad_filters_422(api: Api) -> None:
    for params in ({"tab": "spam"}, {"status": "nope"}, {"sort": "random"}, {"about": "x"}):
        res = await api.client.get(f"{A}/threads", params=params, headers=api.admin())
        assert res.status_code == 422, params
