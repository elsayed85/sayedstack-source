"""Keyed IP hashes (ADR 0019): abuse limits compare these, never addresses. Without the key a hash cannot be
turned back into an address by trying all of IPv4."""

import hashlib
import hmac
import ipaddress


class IpHasher:
    def __init__(self, key: str) -> None:
        self._key = key.encode()

    def hash(self, ip: str) -> bytes:
        """IPv6 counts by its /64 (one subscriber's prefix), so rotating addresses inside it gains nothing."""
        return hmac.new(self._key, _limit_key(ip).encode(), hashlib.sha256).digest()


def _limit_key(ip: str) -> str:
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return ip
    if isinstance(address, ipaddress.IPv6Address):
        if address.ipv4_mapped is not None:
            return str(address.ipv4_mapped)
        return str(ipaddress.IPv6Network((address, 64), strict=False))
    return str(address)
