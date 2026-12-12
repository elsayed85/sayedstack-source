from ask.threads.domain import return_key


def test_return_key_shape() -> None:
    a, b = return_key.generate(), return_key.generate()
    assert a.startswith("ask_rk_")
    assert len(a) == 50
    assert a != b
    assert return_key.looks_valid(a)


def test_digest_is_sha256_and_stable() -> None:
    key = return_key.generate()
    assert len(return_key.digest(key)) == 32
    assert return_key.digest(key) == return_key.digest(key)
    assert return_key.digest(key) != key.encode()


def test_looks_valid_refuses_other_shapes() -> None:
    for bad in ("", "ask_rk_short", "rk_" + "a" * 47, "ask_rk_" + "!" * 43, "ask_rk_" + "a" * 44):
        assert not return_key.looks_valid(bad)
