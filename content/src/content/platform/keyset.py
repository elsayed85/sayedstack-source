"""SQL side of keyset pagination: the condition that continues after a cursor."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import and_, or_

from content.platform.pagination import InvalidCursorError


def after_cursor(column_time: Any, column_id: Any, after: dict[str, Any] | None) -> Any:
    """Keyset condition for `ORDER BY time DESC, id DESC`, or None on the first page."""
    if after is None:
        return None
    try:
        t = datetime.fromisoformat(after["t"])
        i = uuid.UUID(after["id"])
    except (KeyError, TypeError, ValueError) as exc:
        raise InvalidCursorError("invalid cursor") from exc
    return or_(column_time < t, and_(column_time == t, column_id < i))


def cursor_after(t: datetime, item_id: uuid.UUID) -> dict[str, Any]:
    """The cursor values for the last item of a page."""
    return {"t": t.isoformat(), "id": str(item_id)}
