import hashlib
from collections.abc import AsyncIterator
from pathlib import Path

from tests.support.api import Api
from tests.support.images import CLEAN_SVG, image_bytes

URL = "/content/v1/admin/media"


async def upload(api: Api, data: bytes, name: str = "photo.png", ctype: str = "image/png") -> dict:  # type: ignore[type-arg]
    res = await api.client.post(URL, files={"file": (name, data, ctype)}, headers=api.admin())
    return {"status": res.status_code, "body": res.json()}


async def test_upload_png_stores_it_under_a_content_address(api: Api, tmp_path: Path) -> None:
    data = image_bytes("PNG", 1200, 630)
    res = await upload(api, data, name="../../Cover Image.jpg", ctype="image/jpeg")
    assert res["status"] == 201, res
    body = res["body"]
    digest = hashlib.sha256(data).hexdigest()
    assert body["content_type"] == "image/png"  # sniffed, not trusted
    assert (body["width"], body["height"], body["size_bytes"]) == (1200, 630, len(data))
    assert body["url"] == f"https://media.example.test/{digest[:2]}/{digest}.png"
    assert body["original_filename"] == "Cover Image.jpg"
    assert (tmp_path / digest[:2] / f"{digest}.png").read_bytes() == data


async def test_same_bytes_twice_is_the_same_media(api: Api) -> None:
    data = image_bytes("JPEG")
    first = await upload(api, data)
    second = await upload(api, data, name="again.jpg")
    assert (first["status"], second["status"]) == (201, 200)
    assert first["body"]["id"] == second["body"]["id"]


async def test_clean_svg_is_stored(api: Api) -> None:
    res = await upload(api, CLEAN_SVG, name="logo.svg", ctype="image/svg+xml")
    assert res["status"] == 201
    assert res["body"]["content_type"] == "image/svg+xml"
    assert res["body"]["width"] is None


async def test_refusals(api: Api) -> None:
    text = await upload(api, b"just text", name="notes.png")
    assert (text["status"], text["body"]["type"].rsplit("/", 1)[1]) == (415, "unsupported-media-type")
    broken = await upload(api, image_bytes("PNG", 64, 64)[:40])
    assert (broken["status"], broken["body"]["type"].rsplit("/", 1)[1]) == (422, "corrupt-image")
    unsafe = await upload(api, b'<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>', name="x.svg")
    assert (unsafe["status"], unsafe["body"]["type"].rsplit("/", 1)[1]) == (422, "unsafe-svg")
    assert "script" in unsafe["body"]["detail"]


async def test_too_large_is_refused(api: Api) -> None:
    res = await upload(api, b"\x89PNG\r\n\x1a\n" + b"0" * (5 * 1024 * 1024))
    assert (res["status"], res["body"]["type"].rsplit("/", 1)[1]) == (413, "too-large")


async def test_missing_file_is_a_validation_error(api: Api) -> None:
    res = await api.client.post(URL, data={"other": "x"}, headers=api.admin())
    assert res.status_code == 422


async def test_list_newest_first(api: Api) -> None:
    for size in (1, 2, 3):
        await upload(api, image_bytes("PNG", size, size))
        api.clock.advance(minutes=1)
    page = (await api.client.get(URL, params={"limit": 2}, headers=api.admin())).json()
    assert [m["width"] for m in page["items"]] == [3, 2]
    rest = (await api.client.get(URL, params={"cursor": page["next_cursor"]}, headers=api.admin())).json()
    assert [m["width"] for m in rest["items"]] == [1]
    assert rest["next_cursor"] is None


async def test_media_needs_the_admin_scope(api: Api) -> None:
    assert (await api.client.get(URL)).status_code == 401
    assert (await api.client.get(URL, headers=api.member())).status_code == 403


async def test_social_image_checks_use_the_uploaded_size(api: Api) -> None:
    small = (await upload(api, image_bytes("PNG", 600, 315)))["body"]
    topic = await api.create_topic()
    post = await api.create_post(
        kind="note",
        lang="en",
        slug="with-image",
        title="With image",
        topic_ids=[topic],
        seo={"social_image_url": small["url"], "social_image_alt": "A dot"},
    )
    codes = {c["code"] for c in post["checks"]}
    assert "social-image-size" in codes
    big = (await upload(api, image_bytes("PNG", 1200, 630)))["body"]
    res = await api.client.put(
        f"/content/v1/admin/posts/{post['id']}",
        json={
            "kind": "note",
            "lang": "en",
            "slug": "with-image",
            "title": "With image",
            "topic_ids": [topic],
            "seo": {"social_image_url": big["url"], "social_image_alt": "A dot"},
            "revision": post["revision"],
        },
        headers=api.admin(),
    )
    assert "social-image-size" not in {c["code"] for c in res.json()["checks"]}


async def test_local_storage_serves_uploads_in_development(api: Api) -> None:
    data = image_bytes("PNG")
    body = (await upload(api, data))["body"]
    key = body["url"].removeprefix("https://media.example.test/")
    res = await api.client.get(f"/_media/{key}")
    assert (res.status_code, res.content, res.headers["content-type"]) == (200, data, "image/png")
    assert res.headers["x-content-type-options"] == "nosniff"


async def test_the_token_is_checked_before_the_body_is_read(api: Api) -> None:
    res = await api.client.post(
        URL, content=b"not multipart at all", headers={"Content-Type": "multipart/form-data; boundary=x"}
    )
    assert res.status_code == 401


async def test_a_streamed_body_over_the_limit_is_refused(api: Api) -> None:
    async def chunks() -> AsyncIterator[bytes]:  # no Content-Length: the size is only known while reading
        yield b'--x\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\n\r\n'
        for _ in range(6):
            yield b"0" * (1024 * 1024)
        yield b"\r\n--x--\r\n"

    headers = {**api.admin(), "Content-Type": "multipart/form-data; boundary=x"}
    res = await api.client.post(URL, content=chunks(), headers=headers)
    assert (res.status_code, res.json()["type"].rsplit("/", 1)[1]) == (413, "too-large")


async def test_a_json_body_is_a_validation_error(api: Api) -> None:
    res = await api.client.post(URL, json={"file": "x"}, headers=api.admin())
    assert res.status_code == 422
