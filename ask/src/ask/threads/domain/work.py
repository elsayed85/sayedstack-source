"""The work block of a work conversation: who wants to work with Sayed, and how to reach them (ADR 0019)."""

import re
from dataclasses import dataclass
from typing import Literal, get_args

from ask.threads.domain.errors import InvalidThreadError

Purpose = Literal["hiring", "freelance"]
MAX_NAME = 80
MAX_URL = 300
_URL = re.compile(r"^https?://[^\s/$.?#][^\s]*$", re.IGNORECASE)
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


def _limit(field: str, value: str | None, size: int) -> None:
    if value is not None and len(value) > size:
        raise InvalidThreadError(f"work.{field}", f"at most {size} characters")


@dataclass(frozen=True, slots=True)
class WorkDetails:
    purpose: Purpose
    name: str | None
    company: str | None
    link: str | None
    contact: str | None

    @classmethod
    def create(
        cls, *, purpose: str, name: str | None, company: str | None, link: str | None, contact: str | None
    ) -> WorkDetails:
        if purpose not in get_args(Purpose):
            raise InvalidThreadError("work.purpose", "must be hiring or freelance")
        name, company, link, contact = _clean(name), _clean(company), _clean(link), _clean(contact)
        _limit("name", name, MAX_NAME)
        _limit("company", company, MAX_NAME)
        _limit("link", link, MAX_URL)
        _limit("contact", contact, MAX_URL)
        if link is not None and not _URL.match(link):
            raise InvalidThreadError("work.link", "must be an http(s) URL")
        if contact is not None and not (_EMAIL.match(contact) or _URL.match(contact)):
            raise InvalidThreadError("work.contact", "must be an email address or an http(s) URL")
        return cls(purpose=purpose, name=name, company=company, link=link, contact=contact)  # type: ignore[arg-type]
