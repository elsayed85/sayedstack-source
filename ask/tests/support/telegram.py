"""A fake Telegram Bot API that records the texts it was sent."""

import json

import httpx


class FakeTelegram:
    def __init__(self) -> None:
        self.texts: list[str] = []

    def transport(self) -> httpx.MockTransport:
        def handler(request: httpx.Request) -> httpx.Response:
            self.texts.append(json.loads(request.content)["text"])
            return httpx.Response(200, json={"ok": True})

        return httpx.MockTransport(handler)
