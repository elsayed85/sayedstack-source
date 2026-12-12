"""An uploaded file: content-addressed, immutable, described by what its bytes are."""

import re
import uuid
from dataclasses import dataclass
from datetime import datetime

MAX_FILENAME = 255
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


@dataclass(frozen=True, slots=True)
class Inspected:
    """What the bytes are, decided from the bytes alone."""

    content_type: str
    ext: str
    width: int | None
    height: int | None


@dataclass(frozen=True, slots=True)
class Media:
    id: uuid.UUID
    storage_key: str
    url: str
    content_type: str
    size_bytes: int
    width: int | None
    height: int | None
    sha256: str
    original_filename: str
    uploaded_by: uuid.UUID
    created_at: datetime


def storage_key(sha256: str, ext: str) -> str:
    """Content address: the same bytes always land on the same key, so stored files never change."""
    return f"{sha256[:2]}/{sha256}.{ext}"


def clean_filename(name: str) -> str:
    """Keeps the last path segment, drops control characters, bounds the length. Display only."""
    base = re.split(r"[/\\]", name)[-1]
    return _CONTROL.sub("", base).strip()[:MAX_FILENAME] or "upload"
