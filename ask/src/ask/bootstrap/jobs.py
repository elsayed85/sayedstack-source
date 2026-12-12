"""Background work in the API process: the batched Telegram ping every minute, retention every hour."""

import asyncio
import logging
from dataclasses import asdict
from datetime import datetime, timedelta

from ask.bootstrap.container import Container

log = logging.getLogger("ask.jobs")
TICK_SECONDS = 60
RETENTION_EVERY = timedelta(hours=1)


async def _loop(container: Container) -> None:
    last_retention: datetime | None = None
    while True:
        await asyncio.sleep(TICK_SECONDS)
        await container.notifier.flush()
        now = container.clock.now()
        if last_retention is None or now - last_retention >= RETENTION_EVERY:
            last_retention = now
            try:
                report = await container.retention.run()
                log.info("retention", extra=asdict(report))
            except Exception:
                log.exception("retention failed")


def start(container: Container) -> asyncio.Task[None]:
    return asyncio.create_task(_loop(container), name="ask-jobs")
