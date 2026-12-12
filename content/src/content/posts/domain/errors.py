"""Errors the posts domain raises. Adapters map them to problem responses."""

from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from content.posts.domain.seo import Check


@dataclass(frozen=True, slots=True)
class FieldProblem:
    field: str
    code: str
    message: str


class PostsDomainError(Exception):
    """Base class for rule violations in this module."""


class InvalidPostError(PostsDomainError):
    def __init__(self, problems: list[FieldProblem]) -> None:
        super().__init__("; ".join(f"{p.field}: {p.code}" for p in problems))
        self.problems = problems


class PublishBlockedError(PostsDomainError):
    """The post has checklist errors, so it cannot be (or stay) published."""

    def __init__(self, checks: list[Check]) -> None:
        super().__init__(", ".join(c.code for c in checks))
        self.checks = checks


class IllegalTransitionError(PostsDomainError):
    pass


class RevisionConflictError(PostsDomainError):
    def __init__(self, expected: int, actual: int) -> None:
        super().__init__(f"expected revision {expected}, current is {actual}")
        self.actual = actual


class PostRuleViolationError(PostsDomainError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


class SeriesOrderMismatchError(PostsDomainError):
    """The ids given to order a series are not exactly the series' posts in that language (ADR 0017)."""
