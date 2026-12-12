from ask.platform.ip_hash import IpHasher

KEY = "k" * 32


def test_same_ip_same_hash_and_never_the_ip() -> None:
    h = IpHasher(KEY)
    assert h.hash("203.0.113.7") == h.hash("203.0.113.7")
    assert len(h.hash("203.0.113.7")) == 32
    assert b"203.0.113.7" not in h.hash("203.0.113.7")


def test_different_ips_and_keys_differ() -> None:
    assert IpHasher(KEY).hash("203.0.113.7") != IpHasher(KEY).hash("203.0.113.8")
    assert IpHasher(KEY).hash("203.0.113.7") != IpHasher("j" * 32).hash("203.0.113.7")


def test_ipv6_counts_by_its_64_bit_prefix() -> None:
    h = IpHasher(KEY)
    assert h.hash("2001:db8:1:2::1") == h.hash("2001:db8:1:2:ffff:ffff:ffff:ffff")
    assert h.hash("2001:db8:1:2::1") != h.hash("2001:db8:1:3::1")
    assert h.hash("::ffff:203.0.113.7") == h.hash("203.0.113.7")
