"""A series' order is set in one call, and admins can list a series' posts (ADR 0017)."""

from typing import Any

from tests.support.api import Api

POSTS = "/content/v1/admin/posts"
SERIES = "/content/v1/admin/series"


async def make_series(api: Api, slug: str = "mcp") -> str:
    res = await api.client.post(
        SERIES, json={"slug": slug, "translations": {"en": {"name": "MCP"}}}, headers=api.admin()
    )
    assert res.status_code == 201, res.text
    return str(res.json()["id"])


async def part(
    api: Api, series_id: str, position: int, *, lang: str = "en", slug: str | None = None
) -> dict[str, Any]:
    return await api.create_post(
        kind="note",
        lang=lang,
        slug=slug or f"part-{position}",
        title=f"Part {position}",
        series={"series_id": series_id, "position": position},
    )


async def order(api: Api, series_id: str, lang: str, ids: list[str]) -> Any:
    return await api.client.put(
        f"{SERIES}/{series_id}/order", json={"lang": lang, "post_ids": ids}, headers=api.admin()
    )


async def positions(api: Api, series_id: str) -> dict[str, tuple[int, int]]:
    res = await api.client.get(POSTS, params={"series_id": series_id}, headers=api.admin())
    assert res.status_code == 200, res.text
    return {p["id"]: (p["series"]["position"], p["revision"]) for p in res.json()["items"]}


async def test_reorder_renumbers_in_the_given_order(api: Api) -> None:
    series_id = await make_series(api)
    a, b, c = [await part(api, series_id, n) for n in (1, 2, 3)]

    res = await order(api, series_id, "en", [c["id"], a["id"], b["id"]])

    assert res.status_code == 200, res.text
    assert [(p["id"], p["series"]["position"]) for p in res.json()] == [
        (c["id"], 1),
        (a["id"], 2),
        (b["id"], 3),
    ]


async def test_swapping_two_posts_does_not_collide(api: Api) -> None:
    series_id = await make_series(api)
    a, b = [await part(api, series_id, n) for n in (1, 2)]

    res = await order(api, series_id, "en", [b["id"], a["id"]])

    assert res.status_code == 200, res.text
    assert await positions(api, series_id) == {b["id"]: (1, 2), a["id"]: (2, 2)}


async def test_only_moved_posts_get_a_new_revision(api: Api) -> None:
    series_id = await make_series(api)
    a, b, c = [await part(api, series_id, n) for n in (1, 2, 3)]

    await order(api, series_id, "en", [a["id"], c["id"], b["id"]])

    assert await positions(api, series_id) == {a["id"]: (1, 1), c["id"]: (2, 2), b["id"]: (3, 2)}


async def test_gaps_close_when_reordering(api: Api) -> None:
    series_id = await make_series(api)
    a = await part(api, series_id, 4)
    b = await part(api, series_id, 9)

    res = await order(api, series_id, "en", [a["id"], b["id"]])

    assert [p["series"]["position"] for p in res.json()] == [1, 2]


async def test_ids_must_be_exactly_the_series_posts_in_that_language(api: Api) -> None:
    series_id = await make_series(api)
    a, b = [await part(api, series_id, n) for n in (1, 2)]
    german = await part(api, series_id, 1, lang="de")
    before = await positions(api, series_id)

    for ids in ([a["id"]], [a["id"], b["id"], german["id"]], [a["id"], a["id"], b["id"]]):
        res = await order(api, series_id, "en", ids)
        assert res.status_code == 422, ids
        assert res.json()["type"].endswith("/series-order-mismatch")

    assert await positions(api, series_id) == before


async def test_unknown_series_is_not_found(api: Api) -> None:
    res = await order(api, "0190a5d0-0000-7000-8000-000000000000", "en", [])
    assert res.status_code == 404
    assert res.json()["type"].endswith("/series-not-found")


async def test_admin_list_filters_by_series_and_includes_drafts(api: Api) -> None:
    series_id = await make_series(api)
    other_id = await make_series(api, "other")
    draft = await part(api, series_id, 1)
    await part(api, other_id, 1, slug="other-part")

    res = await api.client.get(POSTS, params={"series_id": series_id}, headers=api.admin())

    assert [p["id"] for p in res.json()["items"]] == [draft["id"]]


async def test_admin_summaries_carry_series_and_translation_key(api: Api) -> None:
    series_id = await make_series(api)
    await api.create_post(
        kind="note",
        lang="en",
        slug="keyed",
        title="Keyed",
        translation_key="keyed",
        series={"series_id": series_id, "position": 1},
    )

    item = (await api.client.get(POSTS, headers=api.admin())).json()["items"][0]

    assert item["series"] == {"series_id": series_id, "position": 1}
    assert item["translation_key"] == "keyed"
