"""Return keys: the only way back to an anonymous thread (ADR 0019). Only their SHA-256 is stored."""

import hashlib
import re
import secrets

PREFIX = "ask_rk_"
_SHAPE = re.compile(r"^ask_rk_[A-Za-z0-9_-]{43}$")


def generate() -> str:
    """`ask_rk_` + 32 random bytes in base64url (43 chars); the prefix lets secret scanners find leaks."""
    return PREFIX + secrets.token_urlsafe(32)


def digest(key: str) -> bytes:
    """What is stored and looked up. A plain hash is enough: the key carries 256 bits of randomness."""
    return hashlib.sha256(key.encode()).digest()


def looks_valid(key: str) -> bool:
    return bool(_SHAPE.match(key))
