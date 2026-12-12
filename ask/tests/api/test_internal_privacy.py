from typing import Any

from tests.support.api import Api
from tests.support.tokens import API

SUB = "0193f3c4-0000-7000-8000-000000000002"  # TokenFactory.member()'s sub
DEL = "/internal/v1/user-deletions"


async def answered(api: Api, **kw: Any) -> str:
    created = await api.ask(**kw)
    thread_id: str = created["thread"]["id"]
    await api.owner(thread_id, lambda t: t.answer("A", now=api.clock.now()))
    return thread_id


async def test_deletion_removes_threads_and_likes_and_fixes_counts(api: Api) -> None:
    own = await answered(api, headers=api.member())
    await api.ask(headers=api.member(), kind="conversation", body="Private")
    other = await answered(api)
    await api.client.put(f"/ask/v1/questions/{other}/like", headers=api.member())
    res = await api.client.post(DEL, json={"sub": SUB}, headers=api.internal("users:delete"))
    assert res.status_code == 204
    assert (await api.client.get(f"/ask/v1/questions/{own}")).status_code == 404
    assert (await api.client.get("/ask/v1/threads/mine", headers=api.member())).json()["items"] == []
    assert (await api.client.get(f"/ask/v1/questions/{other}")).json()["like_count"] == 0


async def test_deletion_twice_204(api: Api) -> None:
    for _ in range(2):
        res = await api.client.post(DEL, json={"sub": SUB}, headers=api.internal("users:delete"))
        assert res.status_code == 204


async def test_internal_routes_refuse_api_audience_and_wrong_scope(api: Api) -> None:
    api_token = api.tokens.mint(
        aud=API, scope="users:delete users:export", sub="service:auth", client_id="auth"
    )
    export = f"/internal/v1/users/{SUB}/export"
    for method, url, scope in (("POST", DEL, "users:export"), ("GET", export, "users:delete")):
        body = {"json": {"sub": SUB}} if method == "POST" else {}
        assert (await api.client.request(method, url, **body)).status_code == 401  # type: ignore[arg-type]
        auth = {"Authorization": f"Bearer {api_token}"}
        assert (await api.client.request(method, url, headers=auth, **body)).status_code == 401  # type: ignore[arg-type]
        assert (await api.client.request(method, url, headers=api.internal(scope), **body)).status_code == 403  # type: ignore[arg-type]


async def test_export_contains_threads_with_messages_and_likes(api: Api) -> None:
    own = await answered(api, headers=api.member())
    other = await answered(api)
    await api.client.put(f"/ask/v1/questions/{other}/like", headers=api.member())
    res = await api.client.get(f"/internal/v1/users/{SUB}/export", headers=api.internal("users:export"))
    assert res.status_code == 200
    data = res.json()
    assert [t["id"] for t in data["threads"]] == [own]
    assert [m["author"] for m in data["threads"][0]["messages"]] == ["asker", "owner"]
    assert [lk["question_id"] for lk in data["likes"]] == [other]
