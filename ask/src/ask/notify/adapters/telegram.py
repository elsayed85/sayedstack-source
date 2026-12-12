"""Telegram Bot API: one sendMessage call per ping. The token is part of the URL, so the URL is never logged
(httpx request logs are off, see platform/logging.py) and never put in an error."""

import httpx
from pydantic import SecretStr

API = "https://api.telegram.org"


class TelegramError(Exception):
    pass


class TelegramSender:
    def __init__(self, http: httpx.AsyncClient, token: SecretStr, chat_id: str) -> None:
        self._http = http
        self._token = token
        self._chat_id = chat_id

    async def send(self, text: str) -> None:
        url = f"{API}/bot{self._token.get_secret_value()}/sendMessage"
        body = {"chat_id": self._chat_id, "text": text, "disable_web_page_preview": True}
        try:
            res = await self._http.post(url, json=body, timeout=5.0)
        except httpx.HTTPError as exc:
            raise TelegramError(type(exc).__name__) from None
        if res.status_code != 200:
            raise TelegramError(f"telegram answered {res.status_code}")
