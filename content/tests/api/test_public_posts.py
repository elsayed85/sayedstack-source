from typing import Any

from tests.support.api import Api

PUBLIC = "/content/v1"
MEDIA = "https://media.example.test"
DESCRIPTION = (
    "A practical walk through the boundaries that keep an agent reliable in production systems today."
)


async def published(api: Api, slug: str, topic_ids: list[str], **fields: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "kind": "note",
        "lang": "en",
        "slug": slug,
        "title": slug.replace("-", " ").title(),
        "description": DESCRIPTION,
        "body_mdx": f"About {slug}.\n",
        "topic_ids": topic_ids,
        **fields,
    }
    post = await api.create_post(**body)
    res = await api.publish(post["id"])
    assert res.status_code == 200, res.text
    api.clock.advance(minutes=1)
    data: dict[str, Any] = res.json()
    return data


async def test_drafts_are_invisible(api: Api) -> None:
    topic = await api.create_topic()
    await api.create_post(kind="note", lang="en", slug="draft", title="Draft", topic_ids=[topic])
    assert (await api.client.get(f"{PUBLIC}/posts")).json()["items"] == []
    assert (await api.client.get(f"{PUBLIC}/posts/en/draft")).status_code == 404


async def test_list_summary_and_full(api: Api) -> None:
    topic = await api.create_topic()
    await published(api, "hello", [topic], seo={"title": "Hello, SEO"})
    summary = (await api.client.get(f"{PUBLIC}/posts")).json()["items"][0]
    assert summary["body_mdx"] is None
    assert summary["topics"] == [{"slug": "ai-agents", "name": "AI agents"}]
    assert summary["seo"]["title"] == "Hello, SEO"
    assert summary["seo"]["description"] == DESCRIPTION  # falls back to the description
    full = (await api.client.get(f"{PUBLIC}/posts", params={"fields": "full"})).json()["items"][0]
    assert full["body_mdx"] == "About hello.\n"


async def test_filters(api: Api) -> None:
    agents = await api.create_topic("ai-agents", "AI agents")
    python = await api.create_topic("python", "Python")
    await published(api, "a", [agents], tags=["llm"])
    await published(api, "b", [python], kind="snippet", body_mdx="```py\nprint(1)\n```\n")
    await published(api, "c", [python], lang="de")

    async def slugs(**params: str) -> list[str]:
        return [p["slug"] for p in (await api.client.get(f"{PUBLIC}/posts", params=params)).json()["items"]]

    assert await slugs() == ["c", "b", "a"]
    assert await slugs(topic="python") == ["c", "b"]
    assert await slugs(kind="snippet") == ["b"]
    assert await slugs(lang="de") == ["c"]
    assert await slugs(tag="llm") == ["a"]
    assert await slugs(topic="nope") == []


async def test_cursor_walks_posts_sharing_a_publish_time(api: Api) -> None:
    topic = await api.create_topic()
    ids = []
    for i in range(4):
        post = await api.create_post(
            kind="note",
            lang="en",
            slug=f"p{i}",
            title=f"P{i}",
            description=DESCRIPTION,
            body_mdx="x\n",
            topic_ids=[topic],
        )
        await api.publish(post["id"])  # the clock does not move: all share published_at
        ids.append(post["id"])
    seen: list[str] = []
    cursor = None
    while True:
        params: dict[str, Any] = {"limit": 3} | ({"cursor": cursor} if cursor else {})
        page = (await api.client.get(f"{PUBLIC}/posts", params=params)).json()
        seen += [p["id"] for p in page["items"]]
        if not (cursor := page["next_cursor"]):
            break
    assert sorted(seen) == sorted(ids)
    assert len(seen) == 4


async def test_limit_is_bounded(api: Api) -> None:
    assert (await api.client.get(f"{PUBLIC}/posts", params={"limit": 101})).status_code == 422


async def test_related_posts_ranked_by_shared_topics_then_tags(api: Api) -> None:
    agents = await api.create_topic("ai-agents", "AI agents")
    python = await api.create_topic("python", "Python")
    await published(api, "same-topic", [agents])
    await published(api, "same-tag", [python], tags=["llm"])
    await published(api, "unrelated", [python])
    await published(api, "other-language", [agents], lang="de")
    await published(api, "main", [agents], tags=["llm"])
    detail = (await api.client.get(f"{PUBLIC}/posts/en/main")).json()
    assert [r["slug"] for r in detail["related"]] == ["same-topic", "same-tag"]
    assert detail["body_mdx"] == "About main.\n"


async def test_detail_lists_published_translations(api: Api) -> None:
    topic = await api.create_topic()
    en_post = await published(api, "agent-boundaries", [topic], translation_key="agents")
    de_post = await published(api, "agenten-grenzen", [topic], lang="de", translation_key="agents")
    draft = await api.create_post(
        kind="note",
        lang="ar",
        slug="hudud",
        title="Hudud",
        description=DESCRIPTION,
        body_mdx="About hudud.\n",
        topic_ids=[topic],
        translation_key="agents",
    )
    await published(api, "other-group", [topic], lang="ar", translation_key="other")

    en = (await api.client.get(f"{PUBLIC}/posts/en/agent-boundaries")).json()
    assert en["translations"] == [  # drafts are left out
        {"id": de_post["id"], "lang": "de", "slug": "agenten-grenzen"}
    ]
    de = (await api.client.get(f"{PUBLIC}/posts/de/agenten-grenzen")).json()
    assert de["translations"] == [{"id": en_post["id"], "lang": "en", "slug": "agent-boundaries"}]

    assert (await api.publish(draft["id"])).status_code == 200
    ar = (await api.client.get(f"{PUBLIC}/posts/ar/hudud")).json()
    assert ar["translations"] == [
        {"id": en_post["id"], "lang": "en", "slug": "agent-boundaries"},
        {"id": de_post["id"], "lang": "de", "slug": "agenten-grenzen"},
    ]


async def test_detail_without_translation_key_has_no_translations(api: Api) -> None:
    topic = await api.create_topic()
    await published(api, "alone", [topic])
    await published(api, "allein", [topic], lang="de")
    assert (await api.client.get(f"{PUBLIC}/posts/en/alone")).json()["translations"] == []


async def test_series_navigation_skips_drafts(api: Api) -> None:
    topic = await api.create_topic()
    res = await api.client.post(
        "/content/v1/admin/series",
        json={
            "slug": "agents-101",
            "translations": {"en": {"name": "Agents 101"}, "de": {"name": "Agenten 101"}},
        },
        headers=api.admin(),
    )
    series_id = res.json()["id"]

    def part(n: int) -> dict[str, Any]:
        return {"series": {"series_id": series_id, "position": n}}

    await published(api, "part-one", [topic], **part(1))
    await api.create_post(kind="note", lang="en", slug="part-two", title="Two", **part(2))  # draft
    await published(api, "part-three", [topic], **part(3))

    nav = (await api.client.get(f"{PUBLIC}/posts/en/part-three")).json()["series"]
    assert nav["name"] == "Agents 101"
    assert (nav["position"], nav["total"]) == (2, 2)
    assert nav["previous"]["slug"] == "part-one"
    assert nav["next"] is None

    detail = (await api.client.get(f"{PUBLIC}/series/en/agents-101")).json()
    assert [p["slug"] for p in detail["parts"]] == ["part-one", "part-three"]
    assert (await api.client.get(f"{PUBLIC}/series/en/missing")).status_code == 404


async def test_topics_with_counts_and_fallback_names(api: Api) -> None:
    topic = await api.create_topic()
    await published(api, "x", [topic])
    await published(api, "y", [topic], lang="de")
    en = (await api.client.get(f"{PUBLIC}/topics", params={"lang": "en"})).json()
    assert en == [{"slug": "ai-agents", "name": "AI agents", "description": "", "post_count": 1}]
    de = (await api.client.get(f"{PUBLIC}/topics", params={"lang": "de"})).json()
    assert de[0]["name"] == "AI agents"  # no German name: English fallback
    assert de[0]["post_count"] == 1
    everything = (await api.client.get(f"{PUBLIC}/topics")).json()
    assert everything[0]["post_count"] == 2


async def test_by_id_returns_published_summary_with_translations(api: Api) -> None:
    topic = await api.create_topic()
    en_post = await published(api, "agent-boundaries", [topic], translation_key="agents")
    de_post = await published(api, "agenten-grenzen", [topic], lang="de", translation_key="agents")

    res = await api.client.get(f"{PUBLIC}/posts/by-id/{en_post['id']}")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["id"] == en_post["id"]
    assert body["slug"] == "agent-boundaries"
    assert body["title"] == "Agent Boundaries"
    assert "body_mdx" not in body
    assert body["translations"] == [{"id": de_post["id"], "lang": "de", "slug": "agenten-grenzen"}]


async def test_by_id_404_for_draft_unknown_and_malformed(api: Api) -> None:
    topic = await api.create_topic()
    draft = await api.create_post(kind="note", lang="en", slug="draft", title="Draft", topic_ids=[topic])
    for post_id in (draft["id"], "0193f3c4-0000-7000-8000-0000000000ff"):
        res = await api.client.get(f"{PUBLIC}/posts/by-id/{post_id}")
        assert res.status_code == 404
        assert res.json()["type"].endswith("post-not-found")
    assert (await api.client.get(f"{PUBLIC}/posts/by-id/not-a-uuid")).status_code == 422
