from typing import Any

from content.media.adapters.storage import R2Storage


class StubS3:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    def put_object(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(kwargs)
        return {}


async def test_r2_sends_type_and_immutable_cache_headers() -> None:
    client = StubS3()
    await R2Storage(client, "media").put("ab/abc.png", b"data", "image/png")
    assert client.calls == [
        {
            "Bucket": "media",
            "Key": "ab/abc.png",
            "Body": b"data",
            "ContentType": "image/png",
            "CacheControl": "public, max-age=31536000, immutable",
        }
    ]
