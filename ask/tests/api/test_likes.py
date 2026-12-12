"""Members like answered public questions; likes are idempotent and private to the member."""

from tests.support.api import Api

Q = "/ask/v1/questions"


async def answered(api: Api) -> str:
    created = await api.ask()
    thread_id: str = created["thread"]["id"]
    await api.owner(thread_id, lambda t: t.answer("An answer", now=api.clock.now()))
    return thread_id


async def test_like_only_answered_public_question(api: Api) -> None:
    opened = await api.ask()
    await api.owner(opened["thread"]["id"], lambda t: t.accept(now=api.clock.now()))
    res = await api.client.put(f"{Q}/{opened['thread']['id']}/like", headers=api.member())
    assert res.status_code == 409
    assert res.json()["type"].endswith("not-likeable")
    conversation = await api.ask(kind="conversation", body="Private")
    assert (
        await api.client.put(f"{Q}/{conversation['thread']['id']}/like", headers=api.member())
    ).status_code == 404
    pending = await api.ask()
    assert (
        await api.client.put(f"{Q}/{pending['thread']['id']}/like", headers=api.member())
    ).status_code == 404


async def test_like_idempotent_put_put_delete_delete(api: Api) -> None:
    thread_id = await answered(api)
    url = f"{Q}/{thread_id}/like"
    assert (await api.client.put(url, headers=api.member())).json() == {"liked": True, "like_count": 1}
    assert (await api.client.put(url, headers=api.member())).json() == {"liked": True, "like_count": 1}
    assert (await api.client.delete(url, headers=api.member())).json() == {"liked": False, "like_count": 0}
    assert (await api.client.delete(url, headers=api.member())).json() == {"liked": False, "like_count": 0}


async def test_like_needs_votes_write(api: Api) -> None:
    thread_id = await answered(api)
    assert (await api.client.put(f"{Q}/{thread_id}/like")).status_code == 401
    token = api.tokens.mint(scope="account questions:write", role="member")
    res = await api.client.put(f"{Q}/{thread_id}/like", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 403


async def test_like_on_deleted_thread_404(api: Api) -> None:
    created = await api.ask()
    thread_id = created["thread"]["id"]
    await api.owner(thread_id, lambda t: t.answer("A", now=api.clock.now()))
    await api.client.delete(f"/ask/v1/threads/{thread_id}", headers=api.key(created["return_key"]))
    res = await api.client.put(f"{Q}/{thread_id}/like", headers=api.member())
    assert res.status_code == 404


async def test_my_likes_lists_only_mine_among_asked(api: Api) -> None:
    a, b = await answered(api), await answered(api)
    await api.client.put(f"{Q}/{a}/like", headers=api.member())
    res = await api.client.get(
        "/ask/v1/me/likes", params=[("question_id", a), ("question_id", b)], headers=api.member()
    )
    assert res.json() == {"liked": [a]}
    too_many = {"question_id": [a] * 101}
    assert (
        await api.client.get("/ask/v1/me/likes", params=too_many, headers=api.member())
    ).status_code == 422
