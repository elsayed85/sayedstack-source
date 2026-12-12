"""Pings reach Telegram with a kind and a link, never what anyone wrote."""

from ask.platform.db import Database
from tests.support.api import build_api

TELEGRAM = {"TELEGRAM_BOT_TOKEN": "123:abc", "TELEGRAM_CHAT_ID": "42"}


async def test_text_never_contains_body_title_nickname_or_contact(db: Database) -> None:
    secrets = ["Zanzibar-body", "Quokka-title", "Marmalade-nick", "pelican@acme.example", "Acme-Corp-X"]
    async with build_api(db, **TELEGRAM) as api:
        work = {"purpose": "hiring", "company": secrets[4], "contact": secrets[3]}
        created = await api.ask(
            kind="conversation", body=secrets[0], title=secrets[1], nickname=secrets[2], work=work
        )
        await api.ask(body=f"{secrets[0]} again", title=secrets[1])
        await api.client.post(
            f"/ask/v1/threads/{created['thread']['id']}/messages",
            json={"body": secrets[0]},
            headers=api.key(created["return_key"]),
        )
        await api.container.notifier.flush()
        assert len(api.telegram.texts) == 2
        assert api.telegram.texts[0].startswith("New work conversation · ")
        assert api.telegram.texts[0].endswith(f"/ask/inbox/work/{created['thread']['id']}")
        for text in api.telegram.texts:
            assert not any(s.lower() in text.lower() for s in secrets), text


async def test_without_telegram_nothing_is_sent(db: Database) -> None:
    async with build_api(db) as api:
        await api.ask(kind="conversation", body="Hi", work={"purpose": "freelance", "contact": "a@b.example"})
        await api.container.notifier.flush()
        assert api.telegram.texts == []
