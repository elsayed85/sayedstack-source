"""What the thread use cases refuse, beyond the domain's own rules."""


class ThreadNotFoundError(Exception):
    """No such thread, or not one the caller may see (the two are never told apart)."""


class PostNotFoundError(Exception):
    """The post a thread should be about is unknown to Content or not published."""


class NotLikeableError(Exception):
    """Only answered public questions can be liked."""


class UnknownTopicError(Exception):
    """The thread names a topic that does not exist."""
