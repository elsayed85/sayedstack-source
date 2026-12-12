import json
import logging

import httpx
import pytest
from pydantic import SecretStr

from ask.notify.adapters.telegram import TelegramSender
from ask.platform.logging import configure_logging


async def test_telegram_request_shape() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"ok": True})

    sender = TelegramSender(
        httpx.AsyncClient(transport=httpx.MockTransport(handler)), SecretStr("123:abc"), "42"
    )
    await sender.send("hello")
    assert str(seen[0].url) == "https://api.telegram.org/bot123:abc/sendMessage"
    assert json.loads(seen[0].content) == {"chat_id": "42", "text": "hello", "disable_web_page_preview": True}


async def test_telegram_error_raises_without_the_token() -> None:
    sender = TelegramSender(
        httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(401))),
        SecretStr("123:abc"),
        "42",
    )
    with pytest.raises(Exception) as exc:
        await sender.send("hello")
    assert "123:abc" not in str(exc.value)


def test_http_client_request_logs_are_off() -> None:
    """httpx logs every request URL at INFO, and the Telegram URL carries the bot token."""
    root = logging.getLogger()
    saved = (root.handlers[:], root.level, {n: logging.getLogger(n).level for n in ("httpx", "httpcore")})
    try:
        configure_logging("DEBUG")
        assert not logging.getLogger("httpx").isEnabledFor(logging.INFO)
        assert not logging.getLogger("httpcore").isEnabledFor(logging.INFO)
    finally:
        root.handlers[:], level, clients = saved
        root.setLevel(level)
        for name, client_level in clients.items():
            logging.getLogger(name).setLevel(client_level)
