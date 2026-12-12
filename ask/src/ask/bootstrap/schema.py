"""Every table of every module, for Alembic and test cleanup."""

from ask.platform.db import metadata
from ask.threads.adapters import tables as _threads  # noqa: F401 (registers tables)
from ask.topics.adapters import tables as _topics  # noqa: F401 (registers tables)

__all__ = ["metadata"]
