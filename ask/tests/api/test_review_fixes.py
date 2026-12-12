"""Fixes from the whole-service review."""

from tests.support.api import Api


async def test_nul_in_text_is_422_not_500(api: Api) -> None:
    bodies = [
        {"kind": "question", "body": "he\u0000llo"},
        {"kind": "question", "body": "hi", "title": "t\u0000"},
        {"kind": "conversation", "body": "hi", "nickname": "L\u0000"},
        {
            "kind": "conversation",
            "body": "hi",
            "work": {"purpose": "hiring", "company": "Ac\u0000me", "contact": "a@b.example"},
        },
    ]
    for body in bodies:
        res = await api.client.post("/ask/v1/threads", json=body)
        assert res.status_code == 422, (body, res.text)
    assert (
        await api.client.get("/ask/v1/admin/threads", params={"q": "a\u0000b"}, headers=api.admin())
    ).status_code == 422
    assert (await api.client.get("/ask/v1/questions", params={"topic": "a\u0000b"})).status_code == 422
    topic = {"slug": "career", "translations": {"en": {"name": "Car\u0000eer"}}}
    assert (await api.client.post("/ask/v1/admin/topics", json=topic, headers=api.admin())).status_code == 422


async def test_database_errors_never_log_parameters(api: Api) -> None:
    assert api.db.engine.sync_engine.hide_parameters is True


async def test_close_resets_the_streak_so_the_asker_can_reopen(api: Api) -> None:
    created = await api.ask(kind="conversation", body="1")
    url, key = f"/ask/v1/threads/{created['thread']['id']}/messages", api.key(created["return_key"])
    for i in range(4):
        assert (await api.client.post(url, json={"body": str(i)}, headers=key)).status_code == 201
    await api.client.post(f"/ask/v1/admin/threads/{created['thread']['id']}/close", headers=api.admin())
    res = await api.client.post(url, json={"body": "reopening"}, headers=key)
    assert res.status_code == 201, res.text
    assert res.json()["status"] == "awaiting_owner"
