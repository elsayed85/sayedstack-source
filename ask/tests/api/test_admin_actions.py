"""Sayed's actions on threads: answer, reply, accept, decline, close, spam, topic and post moves."""

import uuid

import pytest

from tests.support.api import Api

A = "/ask/v1/admin/threads"


async def act(
    api: Api, thread_id: str, action: str, body: dict[str, object] | None = None, method: str = "POST"
) -> dict[str, object]:
    res = await api.client.request(method, f"{A}/{thread_id}/{action}", json=body, headers=api.admin())
    assert res.status_code in (200, 204), res.text
    return res.json() if res.status_code == 200 else {}


async def test_answer_pending_question_goes_public_at_once(api: Api) -> None:
    created = await api.ask()
    thread_id = created["thread"]["id"]
    assert (await api.client.get(f"/ask/v1/questions/{thread_id}")).status_code == 404
    out = await act(api, thread_id, "answer", {"body": "Here is how"})
    assert out["status"] == "answered"
    public = (await api.client.get(f"/ask/v1/questions/{thread_id}")).json()
    assert public["answer"]["body"] == "Here is how"
    edited = await act(api, thread_id, "answer", {"body": "Here is how, better"}, method="PUT")
    assert edited["messages"][-1]["edited_at"] is not None  # type: ignore[index]


async def test_accept_and_decline(api: Api) -> None:
    a, b = await api.ask(), await api.ask(body="Off topic")
    assert (await act(api, a["thread"]["id"], "accept"))["status"] == "open"
    assert (await act(api, b["thread"]["id"], "decline"))["status"] == "declined"
    assert (await api.client.get(f"/ask/v1/questions/{b['thread']['id']}")).status_code == 404


async def test_answer_refreshes_snapshot_best_effort(api: Api) -> None:
    post_id = api.content.publish(title="Old title", slug="old")
    created = await api.ask(post_id=post_id)
    api.content.posts[uuid.UUID(post_id)].update(title="New title", slug="new")
    out = await act(api, created["thread"]["id"], "answer", {"body": "A"})
    assert out["post"] == {"id": post_id, "lang": "en", "slug": "new", "title": "New title"}


async def test_answer_keeps_snapshot_when_content_down(api: Api) -> None:
    post_id = api.content.publish(title="Old title", slug="old")
    created = await api.ask(post_id=post_id)
    api.content.down = True
    out = await act(api, created["thread"]["id"], "answer", {"body": "A"})
    assert out["status"] == "answered"
    assert out["post"]["title"] == "Old title"  # type: ignore[index]


async def test_answer_keeps_snapshot_when_post_unpublished(api: Api) -> None:
    post_id = api.content.publish(title="Old title")
    created = await api.ask(post_id=post_id)
    del api.content.posts[uuid.UUID(post_id)]
    out = await act(api, created["thread"]["id"], "answer", {"body": "A"})
    assert out["post"]["title"] == "Old title"  # type: ignore[index]


async def test_move_strict_422_and_503(api: Api) -> None:
    created = await api.ask()
    url = f"{A}/{created['thread']['id']}/post"
    unknown = await api.client.put(url, json={"post_id": str(uuid.uuid7())}, headers=api.admin())
    assert unknown.status_code == 422
    assert unknown.json()["type"].endswith("post-not-found")
    post_id = api.content.publish(title="Target")
    api.content.down = True
    down = await api.client.put(url, json={"post_id": post_id}, headers=api.admin())
    assert down.status_code == 503
    api.content.down = False
    moved = await api.client.put(url, json={"post_id": post_id}, headers=api.admin())
    assert moved.json()["post"]["title"] == "Target"


async def test_detach_never_calls_content(api: Api) -> None:
    post_id = api.content.publish()
    created = await api.ask(post_id=post_id)
    api.content.calls.clear()
    res = await api.client.put(
        f"{A}/{created['thread']['id']}/post", json={"post_id": None}, headers=api.admin()
    )
    assert res.json()["post"] is None
    assert api.content.calls == []


async def test_assign_topic_and_unknown_topic_422(api: Api) -> None:
    topic = await api.client.post(
        "/ask/v1/admin/topics",
        json={"slug": "career", "translations": {"en": {"name": "Career"}}},
        headers=api.admin(),
    )
    created = await api.ask()
    url = f"{A}/{created['thread']['id']}/topic"
    out = await api.client.put(url, json={"topic_id": topic.json()["id"]}, headers=api.admin())
    assert out.json()["topic"]["slug"] == "career"
    bad = await api.client.put(url, json={"topic_id": str(uuid.uuid7())}, headers=api.admin())
    assert bad.status_code == 422
    cleared = await api.client.put(url, json={"topic_id": None}, headers=api.admin())
    assert cleared.json()["topic"] is None


async def test_reply_flips_conversation_to_awaiting_asker(api: Api) -> None:
    created = await api.ask(kind="conversation", body="Hello")
    out = await act(api, created["thread"]["id"], "messages", {"body": "Hi!"})
    assert out["status"] == "awaiting_asker"
    asker_view = (
        await api.client.get(
            f"/ask/v1/threads/{created['thread']['id']}", headers=api.key(created["return_key"])
        )
    ).json()
    assert asker_view["has_unseen_reply"] is True


async def test_close_then_asker_write_reopens(api: Api) -> None:
    created = await api.ask(kind="conversation", body="Hello")
    assert (await act(api, created["thread"]["id"], "close"))["status"] == "closed"
    res = await api.client.post(
        f"/ask/v1/threads/{created['thread']['id']}/messages",
        json={"body": "One more thing"},
        headers=api.key(created["return_key"]),
    )
    assert res.json()["status"] == "awaiting_owner"


async def test_spam_deletes_and_blocks_ip(api: Api) -> None:
    created = await api.ask(body="Buy cheap things", headers={"X-Real-Ip": "203.0.113.66"})
    res = await api.client.post(f"{A}/{created['thread']['id']}/spam", headers=api.admin())
    assert res.status_code == 204
    assert (await api.client.get(f"{A}/{created['thread']['id']}", headers=api.admin())).status_code == 404
    again = await api.client.post(
        "/ask/v1/threads", json={"kind": "question", "body": "Hi"}, headers={"X-Real-Ip": "203.0.113.66"}
    )
    assert again.status_code == 403
    await api.ask(headers={"X-Real-Ip": "203.0.113.67"})


@pytest.mark.parametrize(
    ("kind", "status", "work"),
    [
        ("question", "pending", False),
        ("question", "open", False),
        ("question", "answered", False),
        ("question", "declined", False),
        ("conversation", "awaiting_owner", False),
        ("conversation", "awaiting_asker", False),
        ("conversation", "closed", False),
        ("conversation", "closed", True),
    ],
)
async def test_delete_any_thread_without_blocking_sender(
    api: Api, kind: str, status: str, work: bool
) -> None:
    address = {"X-Real-Ip": "203.0.113.68"}
    created = await api.ask(kind=kind, headers=address, **({"work": {"purpose": "hiring"}} if work else {}))
    thread_id = created["thread"]["id"]
    actions: dict[str, tuple[str, dict[str, object] | None]] = {
        "open": ("accept", None),
        "answered": ("answer", {"body": "A public answer"}),
        "declined": ("decline", None),
        "awaiting_asker": ("messages", {"body": "A private reply"}),
        "closed": ("close", None),
    }
    if status in actions:
        action, body = actions[status]
        assert (await act(api, thread_id, action, body))["status"] == status
    if status == "answered":
        assert (
            await api.client.put(f"/ask/v1/questions/{thread_id}/like", headers=api.member())
        ).status_code == 200

    # A member cannot delete someone else's thread through the owner endpoint.
    url = f"{A}/{thread_id}"
    assert (await api.client.delete(url, headers=api.member())).status_code == 403
    assert (await api.client.delete(url, headers=api.admin())).status_code == 204
    assert (await api.client.get(url, headers=api.admin())).status_code == 404
    assert (await api.client.get(f"/ask/v1/questions/{thread_id}")).status_code == 404
    assert (
        await api.client.get(f"/ask/v1/threads/{thread_id}", headers=api.key(created["return_key"]))
    ).status_code == 404
    assert (
        await api.client.get("/ask/v1/threads/by-key", headers=api.key(created["return_key"]))
    ).status_code == 404
    assert (await api.client.delete(url, headers=api.admin())).status_code == 404
    # Unlike spam, an ordinary deletion leaves the sender free to ask again.
    await api.ask(headers=address)


async def test_illegal_admin_transitions_409(api: Api) -> None:
    declined = await api.ask()
    await act(api, declined["thread"]["id"], "decline")
    question = await api.ask()
    conversation = await api.ask(kind="conversation", body="Hello")
    for thread_id, action in (
        (declined["thread"]["id"], "answer"),
        (question["thread"]["id"], "messages"),
        (conversation["thread"]["id"], "accept"),
        (conversation["thread"]["id"], "answer"),
        (question["thread"]["id"], "close"),
    ):
        res = await api.client.post(f"{A}/{thread_id}/{action}", json={"body": "x"}, headers=api.admin())
        assert res.status_code == 409, (action, res.text)
        assert res.json()["type"].endswith("illegal-transition")


async def test_actions_on_missing_thread_404(api: Api) -> None:
    res = await api.client.post(f"{A}/{uuid.uuid7()}/accept", headers=api.admin())
    assert res.status_code == 404
