import pytest

from content.media.adapters.inspection import PillowInspector
from content.media.domain.errors import CorruptImageError, UnsafeSvgError, UnsupportedMediaError
from tests.support.images import CLEAN_SVG, image_bytes

inspect = PillowInspector().inspect


@pytest.mark.parametrize(
    ("fmt", "content_type", "ext"),
    [("PNG", "image/png", "png"), ("JPEG", "image/jpeg", "jpg"), ("WEBP", "image/webp", "webp")],
)
def test_raster_images_are_sniffed_with_dimensions(fmt: str, content_type: str, ext: str) -> None:
    result = inspect(image_bytes(fmt, 1200, 630))
    assert (result.content_type, result.ext, result.width, result.height) == (content_type, ext, 1200, 630)


def test_type_comes_from_the_bytes_not_the_name() -> None:
    assert inspect(image_bytes("PNG")).content_type == "image/png"


@pytest.mark.parametrize(
    "data",
    [
        b"hello, plain text",
        b"%PDF-1.7\n",
        b"GIF89a....",
        b"",
        b'<html xmlns="http://www.w3.org/1999/xhtml"/>',
    ],
)
def test_other_types_are_unsupported(data: bytes) -> None:
    with pytest.raises(UnsupportedMediaError):
        inspect(data)


def test_truncated_png_is_corrupt() -> None:
    with pytest.raises(CorruptImageError):
        inspect(image_bytes("PNG", 64, 64)[:40])


def test_clean_svg_is_accepted() -> None:
    result = inspect(CLEAN_SVG)
    assert (result.content_type, result.ext, result.width, result.height) == (
        "image/svg+xml",
        "svg",
        None,
        None,
    )


NS = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"'


def svg(inner: str, attrs: str = "") -> bytes:
    return f"<svg {NS} {attrs}>{inner}</svg>".encode()


@pytest.mark.parametrize(
    "data",
    [
        svg("<script>alert(1)</script>"),
        svg('<circle r="1" onclick="alert(1)"/>'),
        svg("", 'onload="alert(1)"'),
        svg('<a href="https://evil.example"><text>x</text></a>'),
        svg('<use xlink:href="https://evil.example/x.svg#a"/>'),
        svg('<image href="data:image/png;base64,AAAA"/>'),
        svg("<foreignObject><div/></foreignObject>"),
        svg("<style>circle{fill:red}</style>"),
        svg('<rect width="1" height="1" style="fill:url(https://evil.example/x)"/>'),
        svg('<rect width="1" height="1" fill="url(https://evil.example/x)"/>'),
        b'<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg">&x;</svg>',
        b'<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/>',  # not well formed
    ],
)
def test_unsafe_svg_is_refused(data: bytes) -> None:
    with pytest.raises(UnsafeSvgError):
        inspect(data)


@pytest.mark.parametrize(
    "data",
    [
        b'<?xml-stylesheet type="text/css" href="https://evil.example/x.css"?>' + svg("<circle r='1'/>"),
        svg("<circle r='1'/><?php echo 1 ?>"),
        svg('<rect width="1" height="1" style="fill:u\\72l(https://evil.example/x)"/>'),
        svg("<circle r='1'/>", 'xml:base="https://evil.example/"'),
    ],
)
def test_references_hidden_from_the_parser_are_refused(data: bytes) -> None:
    with pytest.raises(UnsafeSvgError):
        inspect(data)


def test_an_xml_declaration_is_still_fine() -> None:
    assert inspect(b'<?xml version="1.0"?>\n' + svg("<circle r='1'/>")).ext == "svg"
