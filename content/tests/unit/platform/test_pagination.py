import pytest

from content.platform.pagination import InvalidCursorError, decode_cursor, encode_cursor


def test_cursor_round_trip() -> None:
    values = {"t": "2026-12-06T12:00:00+00:00", "id": "0193f3c4-0000-7000-8000-000000000001"}
    assert decode_cursor(encode_cursor(values)) == values


@pytest.mark.parametrize("raw", ["", "not base64!", "bm90IGpzb24", "WzEsMl0"])
def test_invalid_cursor(raw: str) -> None:
    with pytest.raises(InvalidCursorError):
        decode_cursor(raw)
