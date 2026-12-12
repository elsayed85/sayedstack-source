from tests.support.api import Api

TOPICS = "/content/v1/admin/topics"


async def test_create_and_list_topic(api: Api) -> None:
    topic_id = await api.create_topic()
    res = await api.client.get(TOPICS, headers=api.admin())
    assert [t["id"] for t in res.json()] == [topic_id]
    assert res.json()[0]["translations"]["en"]["name"] == "AI agents"


async def test_english_name_required(api: Api) -> None:
    res = await api.client.post(
        TOPICS, json={"slug": "x", "translations": {"de": {"name": "X"}}}, headers=api.admin()
    )
    assert res.status_code == 422
    assert res.json()["errors"][0]["code"] == "translation-missing"


async def test_duplicate_slug_is_conflict(api: Api) -> None:
    await api.create_topic()
    res = await api.client.post(
        TOPICS, json={"slug": "ai-agents", "translations": {"en": {"name": "Again"}}}, headers=api.admin()
    )
    assert res.status_code == 409
    assert res.json()["type"].endswith("/slug-taken")


async def test_update_is_public_at_once(api: Api) -> None:
    topic_id = await api.create_topic()
    res = await api.client.put(
        f"{TOPICS}/{topic_id}",
        json={"slug": "agents", "translations": {"en": {"name": "Agents"}, "de": {"name": "Agenten"}}},
        headers=api.admin(),
    )
    assert res.status_code == 200
    assert res.json()["slug"] == "agents"
    public = await api.client.get("/content/v1/topics")
    assert [t["slug"] for t in public.json()] == ["agents"]


async def test_topic_in_use_cannot_be_deleted(api: Api) -> None:
    topic_id = await api.create_topic()
    await api.create_post(kind="note", lang="en", slug="a-note", title="A note", topic_ids=[topic_id])
    res = await api.client.delete(f"{TOPICS}/{topic_id}", headers=api.admin())
    assert res.status_code == 409
    assert res.json()["type"].endswith("/in-use")


async def test_unused_topic_deleted(api: Api) -> None:
    topic_id = await api.create_topic()
    assert (await api.client.delete(f"{TOPICS}/{topic_id}", headers=api.admin())).status_code == 204
    assert (await api.client.get(f"{TOPICS}/{topic_id}", headers=api.admin())).status_code == 404


async def test_series_in_use_cannot_be_deleted(api: Api) -> None:
    res = await api.client.post(
        "/content/v1/admin/series",
        json={"slug": "agents-101", "translations": {"en": {"name": "Agents 101"}}},
        headers=api.admin(),
    )
    series_id = res.json()["id"]
    await api.create_post(
        kind="note", lang="en", slug="part-1", title="Part 1", series={"series_id": series_id, "position": 1}
    )
    res = await api.client.delete(f"/content/v1/admin/series/{series_id}", headers=api.admin())
    assert res.status_code == 409
