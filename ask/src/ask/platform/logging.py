"""JSON logs on stdout with request context (request_id, sub). Never log tokens, secrets or query strings."""

import json
import logging
import sys
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any

_context: ContextVar[dict[str, str] | None] = ContextVar("log_context", default=None)

_STANDARD_ATTRS = frozenset(logging.makeLogRecord({}).__dict__) | {"message", "asctime", "taskName"}


def bind_context(**values: str) -> None:
    """Add values to the current request's log context (for example `sub` once a token is verified)."""
    current = _context.get()
    if current is not None:
        current.update(values)


def new_context(**values: str) -> object:
    """Start a fresh context for one request; returns a token for `reset_context`."""
    return _context.set(dict(values))


def reset_context(token: object) -> None:
    _context.reset(token)  # type: ignore[arg-type]


def current_context() -> dict[str, str]:
    return dict(_context.get() or {})


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        data: dict[str, Any] = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname.lower(),
            "logger": record.name,
            "msg": record.getMessage(),
        }
        data.update(getattr(record, "context", None) or current_context())
        for key, value in record.__dict__.items():
            if key not in _STANDARD_ATTRS and key != "context":
                data[key] = value
        if record.exc_info:
            data["exception"] = self.formatException(record.exc_info)
        return json.dumps(data, default=str, ensure_ascii=False)


class _ContextFilter(logging.Filter):
    """Copies the request context onto the record when it is created, before any handler formats it later."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.context = current_context()
        return True


def configure_logging(level: str) -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    handler.addFilter(_ContextFilter())
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level.upper())
    for noisy in ("uvicorn.access",):
        logging.getLogger(noisy).disabled = True
    # httpx logs each request URL at INFO; the Telegram URL carries the bot token.
    for client in ("httpx", "httpcore"):
        logging.getLogger(client).setLevel(logging.WARNING)
    logging.getLogger("uvicorn.error").handlers.clear()
    logging.getLogger("uvicorn.error").propagate = True
