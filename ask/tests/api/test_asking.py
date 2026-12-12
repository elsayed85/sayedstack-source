"""Asking anonymously or signed in, conversations, editing, deleting and post references."""

from sqlalchemy import text

from tests.support.api import Api

T = "/ask/v1/threads"
MEMBER_B = "0193f3c4-0000-7000-8000-0000000000bb"


async def thread_count(api: Api) -> int:
    async with api.db.transaction():
        return int((await api.db.connection().execute(text("select count(*) from threads"))).scalar_one())


async def test_member_create_has_no_key_and_lists_in_mine(api: Api) -> None:
    created = await api.ask(headers=api.member(), show_identity=True)
    assert created["return_key"] is None
    assert created["thread"]["show_identity"] is True
    mine = (await api.client.get(f"{T}/mine", headers=api.member())).json()
    assert [t["id"] for t in mine["items"]] == [created["thread"]["id"]]


async def test_mine_lists_only_owned_threads(api: Api) -> None:
    anon = await api.ask()
    await api.ask(headers={"Authorization": f"Bearer {api.tokens.member(sub=MEMBER_B)}"})
    own = await api.ask(headers=api.member())
    # holding a key for an anonymous thread does not make it "mine"
    headers = {**api.member(), **api.key(anon["return_key"])}
    mine = (await api.client.get(f"{T}/mine", headers=headers)).json()["items"]
    assert [t["id"] for t in mine] == [own["thread"]["id"]]
    assert (await api.client.get(f"{T}/{anon['thread']['id']}", headers=headers)).status_code == 200


async def test_mine_and_alerts_need_a_member_token(api: Api) -> None:
    assert (await api.client.get(f"{T}/mine")).status_code == 401
    assert (await api.client.get("/ask/v1/me/alerts")).status_code == 401


async def test_invalid_bearer_on_create_401_not_anonymous(api: Api) -> None:
    res = await api.client.post(
        T, json={"kind": "question", "body": "Hi"}, headers={"Authorization": "Bearer not-a-token"}
    )
    assert res.status_code == 401
    assert await thread_count(api) == 0


async def test_token_without_questions_write_is_403(api: Api) -> None:
    token = api.tokens.mint(scope="account", role="member", sub=MEMBER_B)
    res = await api.client.post(
        T, json={"kind": "question", "body": "Hi"}, headers={"Authorization": f"Bearer {token}"}
    )
    assert res.status_code == 403


async def test_honeypot_pretends_success_and_stores_nothing(api: Api) -> None:
    res = await api.client.post(
        T, json={"kind": "question", "body": "Buy now", "website": "http://spam.example"}
    )
    assert res.status_code == 201
    assert res.json()["return_key"].startswith("ask_rk_")
    assert await thread_count(api) == 0


async def test_conversation_back_and_forth_by_key(api: Api) -> None:
    created = await api.ask(kind="conversation", body="Hello, private", nickname="Lena")
    thread_id, key = created["thread"]["id"], created["return_key"]
    assert created["thread"]["status"] == "awaiting_owner"
    await api.owner(thread_id, lambda t: t.reply("Hi Lena", now=api.clock.now()))
    api.clock.advance(minutes=1)

    got = (await api.client.get(f"{T}/{thread_id}", headers=api.key(key))).json()
    assert got["has_unseen_reply"] is True
    assert [m["author"] for m in got["messages"]] == ["asker", "owner"]
    assert (await api.client.post(f"{T}/{thread_id}/seen", headers=api.key(key))).status_code == 204
    assert (await api.client.get(f"{T}/{thread_id}", headers=api.key(key))).json()[
        "has_unseen_reply"
    ] is False

    res = await api.client.post(f"{T}/{thread_id}/messages", json={"body": "Thanks!"}, headers=api.key(key))
    assert res.status_code == 201
    assert res.json()["status"] == "awaiting_owner"
    assert len(res.json()["messages"]) == 3


async def test_work_conversation_keeps_its_details(api: Api) -> None:
    work = {
        "purpose": "freelance",
        "company": "Acme",
        "link": "https://acme.example/p",
        "contact": "a@acme.example",
    }
    created = await api.ask(kind="conversation", body="A project", work=work)
    assert created["thread"]["work"] == {**work, "name": None}


async def test_write_on_question_409_illegal_transition(api: Api) -> None:
    created = await api.ask()
    res = await api.client.post(
        f"{T}/{created['thread']['id']}/messages",
        json={"body": "More"},
        headers=api.key(created["return_key"]),
    )
    assert res.status_code == 409
    assert res.json()["type"].endswith("illegal-transition")


async def test_streak_limit_429(api: Api) -> None:
    created = await api.ask(kind="conversation", body="1")
    url, headers = f"{T}/{created['thread']['id']}/messages", api.key(created["return_key"])
    for i in range(4):
        assert (await api.client.post(url, json={"body": str(i)}, headers=headers)).status_code == 201
    res = await api.client.post(url, json={"body": "6"}, headers=headers)
    assert res.status_code == 429
    assert res.json()["type"].endswith("streak-limit")


async def test_edit_pending_then_not_after_accept(api: Api) -> None:
    created = await api.ask(headers=api.member())
    url = f"{T}/{created['thread']['id']}"
    res = await api.client.put(
        url, json={"title": "Better", "body": "Clearer question"}, headers=api.member()
    )
    assert res.status_code == 200
    assert res.json()["title"] == "Better"
    assert res.json()["messages"][0]["body"] == "Clearer question"
    await api.owner(created["thread"]["id"], lambda t: t.accept(now=api.clock.now()))
    assert (await api.client.put(url, json={"body": "Again"}, headers=api.member())).status_code == 409


async def test_validation_errors_name_the_field(api: Api) -> None:
    res = await api.client.post(T, json={"kind": "question", "body": "Hi", "nickname": "Lena"})
    assert res.status_code == 422
    assert res.json()["type"].endswith("invalid-thread")
    assert res.json()["errors"][0]["field"] == "nickname"
    too_long = await api.client.post(T, json={"kind": "question", "body": "x" * 2001})
    assert too_long.status_code == 422


async def test_follow_up_requires_answered_public_question(api: Api) -> None:
    parent = await api.ask()
    pending = await api.client.post(
        T, json={"kind": "question", "body": "More", "follows_id": parent["thread"]["id"]}
    )
    assert pending.status_code == 422
    assert pending.json()["errors"][0]["field"] == "follows_id"
    await api.owner(parent["thread"]["id"], lambda t: t.answer("A", now=api.clock.now()))
    ok = await api.ask(body="Follow-up", follows_id=parent["thread"]["id"])
    assert ok["thread"]["follows_id"] == parent["thread"]["id"]


async def test_alerts_count_unseen_replies(api: Api) -> None:
    created = await api.ask(headers=api.member())
    alerts = "/ask/v1/me/alerts"
    assert (await api.client.get(alerts, headers=api.member())).json() == {"unseen": 0}
    await api.owner(created["thread"]["id"], lambda t: t.answer("A", now=api.clock.now()))
    api.clock.advance(minutes=1)
    assert (await api.client.get(alerts, headers=api.member())).json() == {"unseen": 1}
    await api.client.post(f"{T}/{created['thread']['id']}/seen", headers=api.member())
    assert (await api.client.get(alerts, headers=api.member())).json() == {"unseen": 0}


async def test_create_with_post_snapshots_from_content(api: Api) -> None:
    post_id = api.content.publish(title="Agent boundaries")
    created = await api.ask(post_id=post_id)
    assert created["thread"]["post"] == {
        "id": post_id,
        "lang": "en",
        "slug": "agent-boundaries",
        "title": "Agent boundaries",
    }


async def test_create_with_unknown_post_422(api: Api) -> None:
    res = await api.client.post(
        T, json={"kind": "question", "body": "Hi", "post_id": "0193f3c4-0000-7000-8000-0000000000ff"}
    )
    assert res.status_code == 422
    assert res.json()["type"].endswith("post-not-found")
    assert await thread_count(api) == 0


async def test_create_with_post_when_content_down_503(api: Api) -> None:
    post_id = api.content.publish()
    api.content.down = True
    res = await api.client.post(T, json={"kind": "question", "body": "Hi", "post_id": post_id})
    assert res.status_code == 503
    assert res.json()["type"].endswith("content-unavailable")
    assert await thread_count(api) == 0


async def test_create_without_post_never_calls_content(api: Api) -> None:
    await api.ask()
    assert api.content.calls == []
