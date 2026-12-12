"""Errors from use cases and repositories (as opposed to domain rule violations)."""


class NotFoundError(Exception):
    def __init__(self, what: str) -> None:
        super().__init__(f"{what} not found")
        self.what = what


class ConflictError(Exception):
    """A uniqueness rule in storage, such as a slug already used in that language."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


class UnknownReferenceError(Exception):
    """The post points at a topic or series that does not exist."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


class InUseError(Exception):
    """A topic or series is still used by posts."""


class NotAllowedError(Exception):
    """The caller may not change this post (authorization policy)."""
