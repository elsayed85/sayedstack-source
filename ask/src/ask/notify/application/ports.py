"""What notifying needs from outside."""

from typing import Protocol


class MessageSender(Protocol):
    async def send(self, text: str) -> None:
        """Delivers one text to Sayed. Raises when it could not."""
        ...
