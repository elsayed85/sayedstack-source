"""Previews (ADR 0018): the dashboard stores a draft under an unguessable id; the site reads it as a post."""

from typing import Any

from sqlalchemy import text

from tests.support.api import Api

ADMIN = "/content/v1/admin/previews"
PUBLIC = "/content/v1/previews"
SERIES = "/content/v1/admin/series"


DESCRIPTION = "A practical walk through the boundaries that keep an agent reliable in production systems."


async def publishable(api: Api, **fields: Any) -> dict[str, Any]:
    """A note that passes the publish checklist."""
    topic = await api.create_topic(f"t-{fields['slug']}", "Topic")
    return draft(kind="note", description=DESCRIPTION, topic_ids=[topic], **fields)


def draft(**fields: Any) -> dict[str, Any]:
    return {"kind": "article", "lang": "en", "slug": "draft", "title": "Hello", "body_mdx": "# Hi\n"} | fields


async def create(api: Api, post: dict[str, Any] | None = None, post_id: str | None = None) -> dict[str, Any]:
    body = {"post_id": post_id, "post": post or draft()}
    res = await api.client.post(ADMIN, json=body, headers=api.admin())
    assert res.status_code == 201, res.text
    data: dict[str, Any] = res.json()
    return data


async def read(api: Api, preview_id: str) -> Any:
    return await api.client.get(f"{PUBLIC}/{preview_id}")


async def test_anyone_with_the_id_reads_the_draft_as_a_post(api: Api) -> None:
    preview = await create(api)

    res = await read(api, preview["id"])

    assert res.status_code == 200, res.text
    post = res.json()
    assert (post["title"], post["body_mdx"], post["kind"]) == ("Hello", "# Hi\n", "article")
    assert post["author"]["login"] == "elsayed85"
    assert post["seo"]["noindex"] is True
    assert (post["related"], post["translations"], post["series"]) == ([], [], None)
    assert res.headers["cache-control"] == "no-store"
    assert res.headers["x-robots-tag"] == "noindex"


async def test_the_id_is_unguessable_and_expires_two_hours_after_creation(api: Api) -> None:
    preview = await create(api)

    assert len(preview["id"]) >= 43
    assert preview["expires_at"] == "2026-12-06T14:00:00Z"


async def test_replacing_a_preview_changes_what_the_site_reads(api: Api) -> None:
    preview = await create(api)

    body = {"post_id": None, "post": draft(title="Changed")}
    res = await api.client.put(f"{ADMIN}/{preview['id']}", json=body, headers=api.admin())

    assert res.status_code == 200, res.text
    assert res.json()["id"] == preview["id"]
    assert (await read(api, preview["id"])).json()["title"] == "Changed"


async def test_a_preview_expires_two_hours_after_its_last_write(api: Api) -> None:
    preview = await create(api)
    api.clock.advance(minutes=119)
    put = await api.client.put(
        f"{ADMIN}/{preview['id']}", json={"post_id": None, "post": draft()}, headers=api.admin()
    )
    assert put.status_code == 200, put.text
    api.clock.advance(minutes=119)
    assert (await read(api, preview["id"])).status_code == 200

    api.clock.advance(minutes=2)

    res = await read(api, preview["id"])
    assert res.status_code == 404
    assert res.json()["type"].endswith("/preview-not-found")
    again = await api.client.put(
        f"{ADMIN}/{preview['id']}", json={"post_id": None, "post": draft()}, headers=api.admin()
    )
    assert again.status_code == 404


async def test_an_unknown_preview_is_not_found(api: Api) -> None:
    assert (await read(api, "x" * 43)).status_code == 404


async def test_a_half_written_draft_can_be_previewed(api: Api) -> None:
    """Saving a post checks the slug and the MDX; a preview doesn't, the site's parser decides."""
    preview = await create(api, draft(slug="", title="", body_mdx="<Unknown>\n\nhalf a sent"))

    assert (await read(api, preview["id"])).json()["body_mdx"] == "<Unknown>\n\nhalf a sent"


async def test_topics_are_named_in_the_posts_language(api: Api) -> None:
    topic = await api.create_topic("ai-agents", "AI agents")

    preview = await create(api, draft(topic_ids=[topic]))

    assert (await read(api, preview["id"])).json()["topics"] == [{"slug": "ai-agents", "name": "AI agents"}]


async def test_a_published_post_keeps_its_date(api: Api) -> None:
    post = await api.create_post(**await publishable(api, slug="live"))
    published = (await api.publish(post["id"])).json()
    api.clock.advance(days=3)

    preview = await create(api, draft(slug="live", title="Edited"), post_id=post["id"])

    read_back = (await read(api, preview["id"])).json()
    assert (read_back["id"], read_back["title"]) == (post["id"], "Edited")
    assert read_back["published_at"] == published["published_at"]


async def test_a_new_draft_is_dated_by_its_last_write(api: Api) -> None:
    preview = await create(api)

    assert (await read(api, preview["id"])).json()["published_at"] == "2026-12-06T12:00:00Z"


async def make_series(api: Api) -> str:
    res = await api.client.post(
        SERIES, json={"slug": "mcp", "translations": {"en": {"name": "MCP"}}}, headers=api.admin()
    )
    assert res.status_code == 201, res.text
    return str(res.json()["id"])


async def published_part(api: Api, series_id: str, position: int) -> dict[str, Any]:
    post = await api.create_post(
        **await publishable(api, slug=f"part-{position}", title=f"Part {position}"),
        series={"series_id": series_id, "position": position},
    )
    assert (await api.publish(post["id"])).status_code == 200
    return post


async def test_a_draft_is_placed_among_the_published_parts_of_its_series(api: Api) -> None:
    series_id = await make_series(api)
    await published_part(api, series_id, 1)
    await published_part(api, series_id, 3)

    preview = await create(api, draft(series={"series_id": series_id, "position": 2}))

    series = (await read(api, preview["id"])).json()["series"]
    assert (series["slug"], series["name"], series["position"], series["total"]) == ("mcp", "MCP", 2, 3)
    assert (series["previous"]["slug"], series["next"]["slug"]) == ("part-1", "part-3")


async def test_a_published_part_is_not_counted_twice(api: Api) -> None:
    series_id = await make_series(api)
    await published_part(api, series_id, 1)
    second = await published_part(api, series_id, 2)

    preview = await create(
        api, draft(slug="part-2", series={"series_id": series_id, "position": 2}), post_id=second["id"]
    )

    series = (await read(api, preview["id"])).json()["series"]
    assert (series["position"], series["total"], series["next"]) == (2, 2, None)


async def test_creating_a_preview_removes_expired_ones(api: Api) -> None:
    await create(api)
    api.clock.advance(hours=3)

    await create(api)

    async with api.db.engine.connect() as conn:
        assert (await conn.execute(text("SELECT count(*) FROM post_previews"))).scalar_one() == 1


async def test_a_preview_takes_the_same_post_body_as_creating_a_post(api: Api) -> None:
    res = await api.client.post(
        ADMIN, json={"post_id": None, "post": {"title": "no kind"}}, headers=api.admin()
    )

    assert res.status_code == 422
