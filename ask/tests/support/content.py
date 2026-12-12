"""A fake Content API: answers GET /content/v1/posts/by-id/{id} from a dict, or fails on demand."""

import uuid
from typing import Any

import httpx

BASE = "http://content.test/content/v1"


class FakeContent:
    def __init__(self) -> None:
        self.posts: dict[uuid.UUID, dict[str, Any]] = {}
        self.down = False
        self.calls: list[str] = []

    def publish(
        self, title: str = "Agent boundaries", lang: str = "en", slug: str = "agent-boundaries"
    ) -> str:
        post_id = uuid.uuid7()
        self.posts[post_id] = {
            "id": str(post_id),
            "lang": lang,
            "slug": slug,
            "title": title,
            "translations": [],
        }
        return str(post_id)

    def transport(self) -> httpx.MockTransport:
        def handler(request: httpx.Request) -> httpx.Response:
            self.calls.append(str(request.url))
            if self.down:
                raise httpx.ConnectTimeout("content is down", request=request)
            prefix = f"{BASE}/posts/by-id/"
            url = str(request.url)
            if not url.startswith(prefix):
                return httpx.Response(404)
            try:
                post = self.posts.get(uuid.UUID(url.removeprefix(prefix)))
            except ValueError:
                return httpx.Response(422)
            if post is None:
                return httpx.Response(
                    404, json={"type": "https://api.sayedstack.com/problems/post-not-found"}
                )
            return httpx.Response(200, json=post)

        return httpx.MockTransport(handler)
