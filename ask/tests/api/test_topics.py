"""Ask topics: Sayed manages them; everyone reads them with their answered-question counts."""

from typing import Any

from tests.support.api import Api

ADMIN = "/ask/v1/admin/topics"
CAREER = {
    "slug": "career",
    "translations": {"en": {"name": "Career", "description": "Jobs"}, "de": {"name": "Karriere"}},
}


async def make(api: Api, body: dict[str, Any] = CAREER) -> str:
    res = await api.client.post(ADMIN, json=body, headers=api.admin())
    assert res.status_code == 201, res.text
    topic_id: str = res.json()["id"]
    return topic_id


async def test_crud_and_public_counts(api: Api) -> None:
    topic_id = await make(api)
    created = await api.ask(topic_id=topic_id)
    await api.owner(created["thread"]["id"], lambda t: t.answer("A", now=api.clock.now()))
    await api.ask(topic_id=topic_id, body="Still pending")

    public = (await api.client.get("/ask/v1/topics")).json()
    assert public == [
        {"id": topic_id, "slug": "career", "name": "Career", "description": "Jobs", "question_count": 1}
    ]

    updated = {"slug": "careers", "translations": {"en": {"name": "Careers"}}}
    res = await api.client.put(f"{ADMIN}/{topic_id}", json=updated, headers=api.admin())
    assert res.status_code == 200
    assert res.json()["slug"] == "careers"
    listed = (await api.client.get(ADMIN, headers=api.admin())).json()
    assert [t["translations"]["en"]["name"] for t in listed] == ["Careers"]

    other = await make(api, {"slug": "life", "translations": {"en": {"name": "Life"}}})
    assert (await api.client.delete(f"{ADMIN}/{other}", headers=api.admin())).status_code == 204
    assert (await api.client.delete(f"{ADMIN}/{other}", headers=api.admin())).status_code == 404


async def test_admin_routes_need_ask_admin(api: Api) -> None:
    assert (await api.client.get(ADMIN)).status_code == 401
    assert (await api.client.post(ADMIN, json=CAREER, headers=api.member())).status_code == 403


async def test_slug_taken_409_and_invalid_422(api: Api) -> None:
    await make(api)
    res = await api.client.post(ADMIN, json=CAREER, headers=api.admin())
    assert res.status_code == 409
    assert res.json()["type"].endswith("topic-slug-taken")
    bad = await api.client.post(
        ADMIN, json={"slug": "Bad Slug", "translations": {"en": {"name": "x"}}}, headers=api.admin()
    )
    assert bad.status_code == 422
    assert bad.json()["type"].endswith("invalid-topic")
    assert bad.json()["errors"][0]["field"] == "slug"


async def test_delete_in_use_409(api: Api) -> None:
    topic_id = await make(api)
    await api.ask(topic_id=topic_id)
    res = await api.client.delete(f"{ADMIN}/{topic_id}", headers=api.admin())
    assert res.status_code == 409
    assert res.json()["type"].endswith("topic-in-use")


async def test_create_thread_with_unknown_topic_422(api: Api) -> None:
    res = await api.client.post(
        "/ask/v1/threads",
        json={"kind": "question", "body": "Hi", "topic_id": "0193f3c4-0000-7000-8000-0000000000ff"},
    )
    assert res.status_code == 422
    assert res.json()["type"].endswith("topic-not-found")


async def test_public_topic_name_in_requested_lang_falls_back_to_en(api: Api) -> None:
    await make(api)
    de = (await api.client.get("/ask/v1/topics", params={"lang": "de"})).json()[0]
    assert (de["name"], de["description"]) == ("Karriere", None)
    ar = (await api.client.get("/ask/v1/topics", params={"lang": "ar"})).json()[0]
    assert ar["name"] == "Career"


async def test_questions_show_their_topic_and_filter_by_slug(api: Api) -> None:
    topic_id = await make(api)
    tagged = await api.ask(topic_id=topic_id)
    assert tagged["thread"]["topic"] == {"id": topic_id, "slug": "career", "name": "Career"}
    other = await api.ask(body="Untagged")
    for created in (tagged, other):
        await api.owner(created["thread"]["id"], lambda t: t.answer("A", now=api.clock.now()))
    res = (await api.client.get("/ask/v1/questions", params={"topic": "career", "lang": "de"})).json()
    assert [q["id"] for q in res["items"]] == [tagged["thread"]["id"]]
    assert res["items"][0]["topic"]["name"] == "Karriere"
    assert (await api.client.get("/ask/v1/questions", params={"topic": "nope"})).json()["items"] == []
