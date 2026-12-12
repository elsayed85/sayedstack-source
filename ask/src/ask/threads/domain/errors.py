"""What the thread rules refuse."""


class InvalidThreadError(ValueError):
    """A field breaks a rule (length, shape, combination)."""

    def __init__(self, field: str, message: str) -> None:
        super().__init__(f"{field}: {message}")
        self.field = field
        self.message = message


class IllegalTransitionError(Exception):
    """The action is not allowed for the thread's kind and status (design §7.4)."""

    def __init__(self, action: str, status: str) -> None:
        super().__init__(f"cannot {action} a thread that is {status}")
        self.action = action
        self.status = status


class StreakLimitError(Exception):
    """The asker has written the most messages in a row a conversation accepts without a reply."""
