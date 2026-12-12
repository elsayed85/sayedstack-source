"""Return keys: shown once, stored hashed, and each opens exactly one thread (ADR 0019)."""

from sqlalchemy import text

from tests.support.api import Api

T = "/ask/v1/threads"


async def test_anonymous_question_returns_key_once(api: Api) -> None:
    created = await api.ask()
    key = created["return_key"]
    assert key.startswith("ask_rk_")
    assert created["thread"]["status"] == "pending"

    res = await api.client.get(f"{T}/by-key", headers=api.key(key))
    assert res.status_code == 200
    assert res.json()["id"] == created["thread"]["id"]
    assert "return_key" not in res.json()

    async with api.db.transaction():
        stored = (await api.db.connection().execute(text("select return_key_hash from threads"))).scalar_one()
    assert key.encode() not in bytes(stored)
    assert len(bytes(stored)) == 32


async def test_key_opens_only_its_thread(api: Api) -> None:
    a = await api.ask()
    b = await api.ask(body="Another question")
    key_a = a["return_key"]
    b_id = b["thread"]["id"]
    assert (await api.client.get(f"{T}/{b_id}", headers=api.key(key_a))).status_code == 404
    assert (
        await api.client.post(f"{T}/{b_id}/messages", json={"body": "x"}, headers=api.key(key_a))
    ).status_code == 404
    assert (await api.client.delete(f"{T}/{b_id}", headers=api.key(key_a))).status_code == 404
    assert (await api.client.get(f"{T}/{b_id}")).status_code == 404
    assert (await api.client.get(f"{T}/{a['thread']['id']}", headers=api.key(key_a))).status_code == 200


async def test_malformed_or_unknown_key_is_404(api: Api) -> None:
    await api.ask()
    for key in ("nope", "ask_rk_" + "a" * 43):
        assert (await api.client.get(f"{T}/by-key", headers=api.key(key))).status_code == 404
    assert (await api.client.get(f"{T}/by-key")).status_code == 404


async def test_delete_by_key_any_status_then_404(api: Api) -> None:
    created = await api.ask()
    thread_id, key = created["thread"]["id"], created["return_key"]
    await api.owner(thread_id, lambda t: t.answer("An answer", now=api.clock.now()))
    assert (await api.client.delete(f"{T}/{thread_id}", headers=api.key(key))).status_code == 204
    assert (await api.client.get(f"{T}/by-key", headers=api.key(key))).status_code == 404


async def test_claim_moves_thread_to_member(api: Api) -> None:
    created = await api.ask(kind="conversation", body="Private")
    thread_id, key = created["thread"]["id"], created["return_key"]
    res = await api.client.post(f"{T}/{thread_id}/claim", headers={**api.member(), **api.key(key)})
    assert res.status_code == 200, res.text
    assert (await api.client.get(f"{T}/by-key", headers=api.key(key))).status_code == 404
    mine = (await api.client.get(f"{T}/mine", headers=api.member())).json()["items"]
    assert [t["id"] for t in mine] == [thread_id]


async def test_claim_needs_both_token_and_key(api: Api) -> None:
    created = await api.ask()
    thread_id = created["thread"]["id"]
    assert (await api.client.post(f"{T}/{thread_id}/claim", headers=api.member())).status_code == 404
    assert (
        await api.client.post(f"{T}/{thread_id}/claim", headers=api.key(created["return_key"]))
    ).status_code == 401
