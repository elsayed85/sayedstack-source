from datetime import timedelta
from typing import Any

import pytest

from tests.support.api import Api

POSTS = "/content/v1/admin/posts"
PUBLIC = "/content/v1/posts/en/agent-boundaries"
MEDIA = "https://media.example.test"
DESCRIPTION = (
    "A practical walk through the boundaries that keep an agent reliable in production systems today."
)


async def complete_post(api: Api, **overrides: Any) -> dict[str, Any]:
    topic_id = await api.create_topic()
    fields: dict[str, Any] = {
        "kind": "article",
        "lang": "en",
        "slug": "agent-boundaries",
        "title": "A reliable agent starts with its boundaries",
        "description": DESCRIPTION,
        "body_mdx": "## Start\n\n<Callout>Hi</Callout>\n",
        "tags": ["AI agents"],
        "topic_ids": [topic_id],
        "cover": {"url": f"{MEDIA}/c.png", "alt": "Three stages"},
        "seo": {"social_image_url": f"{MEDIA}/s.png", "social_image_alt": "Boundaries"},
        **overrides,
    }
    return await api.create_post(**fields)


def replace_body(post: dict[str, Any], **changes: Any) -> dict[str, Any]:
    keys = (
        "kind",
        "lang",
        "slug",
        "title",
        "description",
        "body_mdx",
        "translation_key",
        "tags",
        "topic_ids",
    )
    body = {k: post[k] for k in keys}
    body.update(cover=post["cover"], seo=post["seo"], series=post["series"], revision=post["revision"])
    body["details"] = {k: v for k, v in post["details"].items() if v is not None}
    body.update(changes)
    return body


async def test_create_draft_with_minimal_fields(api: Api) -> None:
    post = await api.create_post(kind="note", lang="en", slug="first-note", title="First note")
    assert post["status"] == "draft"
    assert post["revision"] == 1
    assert post["author"] == {
        "name": "Sayed",
        "login": "elsayed85",
        "picture": "https://avatars.githubusercontent.com/u/1",
    }
    codes = {c["code"] for c in post["checks"] if c["level"] == "error"}
    assert codes == {"description-missing", "topics-missing", "body-missing"}
    assert (await api.client.get("/content/v1/posts/en/first-note")).status_code == 404


async def test_invalid_fields_are_422_with_codes(api: Api) -> None:
    res = await api.client.post(
        POSTS,
        json={
            "kind": "note",
            "lang": "en",
            "slug": "Bad Slug",
            "title": "x",
            "body_mdx": "import X from 'y'\n",
        },
        headers=api.admin(),
    )
    assert res.status_code == 422
    assert {e["code"] for e in res.json()["errors"]} == {"slug-format", "mdx-import-export"}


async def test_reserved_slug_is_422_on_create_and_update(api: Api) -> None:
    res = await api.client.post(
        POSTS, json={"kind": "note", "lang": "en", "slug": "topics", "title": "x"}, headers=api.admin()
    )
    assert res.status_code == 422
    assert {(e["field"], e["code"]) for e in res.json()["errors"]} == {("slug", "slug-reserved")}

    post = await complete_post(api)
    res = await api.client.put(
        f"{POSTS}/{post['id']}", json=replace_body(post, slug="series"), headers=api.admin()
    )
    assert res.status_code == 422
    assert {e["code"] for e in res.json()["errors"]} == {"slug-reserved"}


async def test_unknown_fields_rejected(api: Api) -> None:
    res = await api.client.post(
        POSTS,
        json={"kind": "note", "lang": "en", "slug": "a", "title": "a", "draft": True},
        headers=api.admin(),
    )
    assert res.status_code == 422


async def test_unknown_topic_is_422(api: Api) -> None:
    res = await api.client.post(
        POSTS,
        json={
            "kind": "note",
            "lang": "en",
            "slug": "a",
            "title": "a",
            "topic_ids": ["0193f3c4-0000-7000-8000-00000000ffff"],
        },
        headers=api.admin(),
    )
    assert res.status_code == 422
    assert res.json()["type"].endswith("/unknown-topic")


async def test_slug_unique_per_language(api: Api) -> None:
    await api.create_post(kind="note", lang="en", slug="same", title="Same")
    await api.create_post(kind="note", lang="de", slug="same", title="Gleich")
    res = await api.client.post(
        POSTS, json={"kind": "note", "lang": "en", "slug": "same", "title": "Again"}, headers=api.admin()
    )
    assert res.status_code == 409
    assert res.json()["type"].endswith("/slug-taken")


async def test_publish_blocked_by_checklist(api: Api) -> None:
    post = await api.create_post(kind="note", lang="en", slug="incomplete", title="Incomplete")
    res = await api.publish(post["id"])
    assert res.status_code == 422
    assert res.json()["type"].endswith("/publish-blocked")
    assert {c["code"] for c in res.json()["checks"]} == {
        "description-missing",
        "topics-missing",
        "body-missing",
    }
    assert (await api.client.get(PUBLIC)).status_code == 404


async def test_publish_is_public_at_once(api: Api) -> None:
    post = await complete_post(api)
    res = await api.publish(post["id"])
    assert res.status_code == 200
    assert res.json()["status"] == "published"
    assert res.json()["published_at"] == api.clock.now().isoformat().replace("+00:00", "Z")
    public = await api.client.get(PUBLIC)
    assert public.status_code == 200
    assert public.json()["title"] == post["title"]


async def test_publish_twice_is_409(api: Api) -> None:
    post = await complete_post(api)
    await api.publish(post["id"])
    res = await api.publish(post["id"])
    assert res.status_code == 409
    assert res.json()["type"].endswith("/illegal-transition")


async def test_publish_can_backdate_not_schedule(api: Api) -> None:
    post = await complete_post(api)
    future = (api.clock.now() + timedelta(days=1)).isoformat()
    res = await api.publish(post["id"], published_at=future)
    assert res.status_code == 422
    assert res.json()["type"].endswith("/published-at-future")
    past = (api.clock.now() - timedelta(days=30)).isoformat()
    assert (await api.publish(post["id"], published_at=past)).status_code == 200


async def test_stale_revision_is_409(api: Api) -> None:
    post = await complete_post(api)
    first = await api.client.put(
        f"{POSTS}/{post['id']}", json=replace_body(post, title="One"), headers=api.admin()
    )
    assert first.status_code == 200
    assert first.json()["revision"] == 2
    second = await api.client.put(
        f"{POSTS}/{post['id']}", json=replace_body(post, title="Two"), headers=api.admin()
    )
    assert second.status_code == 409
    assert second.json()["current_revision"] == 2


async def test_editing_published_post_keeps_it_valid_and_is_public_at_once(api: Api) -> None:
    post = (await api.publish((await complete_post(api))["id"])).json()
    broken = await api.client.put(
        f"{POSTS}/{post['id']}", json=replace_body(post, description=""), headers=api.admin()
    )
    assert broken.status_code == 422
    assert broken.json()["type"].endswith("/publish-blocked")
    stored = (await api.client.get(f"{POSTS}/{post['id']}", headers=api.admin())).json()
    assert stored["description"] == DESCRIPTION
    assert stored["revision"] == post["revision"]

    ok = await api.client.put(
        f"{POSTS}/{post['id']}", json=replace_body(post, title="Better title"), headers=api.admin()
    )
    assert ok.status_code == 200
    assert (await api.client.get(PUBLIC)).json()["title"] == "Better title"


async def test_editing_draft_stays_private(api: Api) -> None:
    post = await complete_post(api)
    res = await api.client.put(
        f"{POSTS}/{post['id']}", json=replace_body(post, title="New"), headers=api.admin()
    )
    assert res.status_code == 200
    assert (await api.client.get(PUBLIC)).status_code == 404


async def test_unpublish_and_delete(api: Api) -> None:
    published = (await api.publish((await complete_post(api))["id"])).json()
    res = await api.client.post(f"{POSTS}/{published['id']}/unpublish", headers=api.admin())
    assert res.json()["status"] == "draft"
    again = await api.client.post(f"{POSTS}/{published['id']}/unpublish", headers=api.admin())
    assert again.status_code == 409
    assert (await api.client.get(PUBLIC)).status_code == 404
    assert (await api.client.delete(f"{POSTS}/{published['id']}", headers=api.admin())).status_code == 204
    assert (await api.client.get(f"{POSTS}/{published['id']}", headers=api.admin())).status_code == 404


async def test_deleting_published_post_removes_it_at_once(api: Api) -> None:
    published = (await api.publish((await complete_post(api))["id"])).json()
    assert (await api.client.get(PUBLIC)).status_code == 200
    await api.client.delete(f"{POSTS}/{published['id']}", headers=api.admin())
    assert (await api.client.get(PUBLIC)).status_code == 404


async def test_kind_specific_fields(api: Api) -> None:
    post = await api.create_post(
        kind="talk",
        lang="en",
        slug="pycon-talk",
        title="Agents at PyCon",
        details={"event_name": "PyCon DE", "event_date": "2026-04-01", "slides_url": "https://x.test/s"},
    )
    assert post["details"]["event_name"] == "PyCon DE"
    res = await api.client.post(
        POSTS,
        json={"kind": "note", "lang": "en", "slug": "n", "title": "n", "details": {"event_name": "X"}},
        headers=api.admin(),
    )
    assert res.json()["errors"][0]["code"] == "field-not-allowed-for-kind"


@pytest.mark.parametrize("limit", [1, 2])
async def test_admin_list_paginates_without_gaps(api: Api, limit: int) -> None:
    created = []
    for i in range(3):
        created.append((await api.create_post(kind="note", lang="en", slug=f"n{i}", title=f"N{i}"))["id"])
        api.clock.advance(seconds=1)
    seen: list[str] = []
    cursor = None
    while True:
        params: dict[str, Any] = {"limit": limit} | ({"cursor": cursor} if cursor else {})
        page = (await api.client.get(POSTS, params=params, headers=api.admin())).json()
        seen += [p["id"] for p in page["items"]]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert seen == list(reversed(created))


async def test_admin_list_filters(api: Api) -> None:
    await api.create_post(kind="note", lang="en", slug="a", title="A")
    await api.create_post(kind="article", lang="de", slug="b", title="B")
    res = await api.client.get(POSTS, params={"kind": "article"}, headers=api.admin())
    assert [p["slug"] for p in res.json()["items"]] == ["b"]
    res = await api.client.get(POSTS, params={"lang": "en", "status": "draft"}, headers=api.admin())
    assert [p["slug"] for p in res.json()["items"]] == ["a"]


async def test_invalid_cursor_is_400(api: Api) -> None:
    res = await api.client.get(POSTS, params={"cursor": "nope"}, headers=api.admin())
    assert res.status_code == 400
    assert res.json()["type"].endswith("/invalid-cursor")
