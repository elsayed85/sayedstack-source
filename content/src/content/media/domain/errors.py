"""Why an upload is refused."""


class MediaError(Exception):
    pass


class TooLargeError(MediaError):
    def __init__(self, max_bytes: int) -> None:
        super().__init__(f"files may be at most {max_bytes} bytes")
        self.max_bytes = max_bytes


class UnsupportedMediaError(MediaError):
    def __init__(self) -> None:
        super().__init__("only PNG, JPEG, WebP and SVG images are accepted")


class CorruptImageError(MediaError):
    """The bytes start like a supported image but do not decode."""


class UnsafeSvgError(MediaError):
    """The SVG uses something outside the allowlist (scripts, external references, styles...)."""
