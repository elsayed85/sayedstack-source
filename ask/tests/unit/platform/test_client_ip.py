from starlette.requests import Request

from ask.platform.http import client_ip


def request(headers: dict[str, str], peer: str = "10.0.0.9") -> Request:
    raw = [(k.lower().encode(), v.encode()) for k, v in headers.items()]
    return Request({"type": "http", "headers": raw, "client": (peer, 1234)})


def test_client_ip_prefers_x_real_ip() -> None:
    assert client_ip(request({"X-Real-Ip": "203.0.113.7"})) == "203.0.113.7"


def test_client_ip_falls_back_to_the_peer() -> None:
    assert client_ip(request({})) == "10.0.0.9"


def test_client_ip_ignores_a_malformed_header() -> None:
    assert client_ip(request({"X-Real-Ip": "not an ip"})) == "10.0.0.9"
