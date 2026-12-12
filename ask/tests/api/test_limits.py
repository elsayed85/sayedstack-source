"""Abuse limits through the API: wiring, status codes and the X-Real-Ip budget."""

from datetime import timedelta

from ask.threads.adapters.ip_events import PostgresIpEvents
from tests.support.api import Api

T = "/ask/v1/threads"


def ip(addr: str) -> dict[str, str]:
    return {"X-Real-Ip": addr}


async def test_sixth_thread_in_an_hour_429_with_retry_after(api: Api) -> None:
    for i in range(5):
        await api.ask(kind="conversation", body=f"Hello {i}", headers=ip("203.0.113.7"))
    res = await api.client.post(T, json={"kind": "conversation", "body": "Six"}, headers=ip("203.0.113.7"))
    assert res.status_code == 429
    assert res.json()["type"].endswith("rate-limited")
    assert int(res.headers["retry-after"]) == 3600


async def test_x_real_ip_drives_limits(api: Api) -> None:
    for i in range(5):
        await api.ask(kind="conversation", body=f"Hello {i}", headers=ip("203.0.113.7"))
    await api.ask(kind="conversation", body="From elsewhere", headers=ip("198.51.100.4"))


async def test_member_pending_cap_3_but_conversations_not_counted(api: Api) -> None:
    for i in range(3):
        await api.ask(headers=api.member(), body=f"Question {i}")
    res = await api.client.post(T, json={"kind": "question", "body": "Fourth"}, headers=api.member())
    assert res.status_code == 429
    assert res.json()["type"].endswith("too-many-pending")
    await api.ask(headers=api.member(), kind="conversation", body="Still fine")


async def test_blocked_ip_403_until_expiry(api: Api) -> None:
    hasher = api.container.ip_hasher
    async with api.db.transaction():
        await PostgresIpEvents(api.db).block(hasher.hash("203.0.113.7"), api.clock.now() + timedelta(days=7))
    res = await api.client.post(T, json={"kind": "question", "body": "Hi"}, headers=ip("203.0.113.7"))
    assert res.status_code == 403
    assert res.json()["type"].endswith("blocked")
    api.clock.advance(days=7, seconds=1)
    await api.ask(headers=ip("203.0.113.7"))


async def test_conversation_messages_count_against_the_ip(api: Api) -> None:
    created = await api.ask(kind="conversation", body="Hello", headers=ip("203.0.113.9"))
    url = f"{T}/{created['thread']['id']}/messages"
    res = await api.client.post(
        url, json={"body": "More"}, headers={**api.key(created["return_key"]), **ip("203.0.113.9")}
    )
    assert res.status_code == 201
    async with api.db.transaction():
        times = await PostgresIpEvents(api.db).times(
            api.container.ip_hasher.hash("203.0.113.9"), "message", api.clock.now() - timedelta(days=1)
        )
    assert len(times) == 1
