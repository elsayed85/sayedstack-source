"""Decides what uploaded bytes are: Pillow for raster images, an allowlist check for SVG."""

import io
import re
import warnings
from collections.abc import Callable
from xml.etree.ElementTree import Element, ParseError

from defusedxml import DefusedXmlException
from defusedxml.ElementTree import fromstring
from PIL import Image, UnidentifiedImageError

from content.media.domain.errors import CorruptImageError, UnsafeSvgError, UnsupportedMediaError
from content.media.domain.media import Inspected

MAX_PIXELS = (
    16_000_000  # 4000×4000: decoding stays well inside the 256 MB container; stops decompression bombs
)

# Magic bytes → (Pillow format, content type, extension)
_RASTER: tuple[tuple[Callable[[bytes], bool], str, str, str], ...] = (
    (lambda d: d.startswith(b"\x89PNG\r\n\x1a\n"), "PNG", "image/png", "png"),
    (lambda d: d.startswith(b"\xff\xd8\xff"), "JPEG", "image/jpeg", "jpg"),
    (lambda d: d[:4] == b"RIFF" and d[8:12] == b"WEBP", "WEBP", "image/webp", "webp"),
)

SVG_NS = "http://www.w3.org/2000/svg"
XLINK_NS = "http://www.w3.org/1999/xlink"
ALLOWED_SVG_ELEMENTS = frozenset(
    {
        "svg", "g", "defs", "title", "desc", "symbol", "use",
        "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
        "text", "tspan", "textPath",
        "linearGradient", "radialGradient", "stop", "pattern", "clipPath", "mask", "marker",
        "filter", "feBlend", "feColorMatrix", "feComposite", "feDropShadow", "feFlood",
        "feGaussianBlur", "feMerge", "feMergeNode", "feOffset",
    }
)  # fmt: skip
_URL_REF = re.compile(r"url\(\s*['\"]?([^)'\"]*)", re.IGNORECASE)
_BAD_VALUE = re.compile(r"javascript:|@import|expression\(", re.IGNORECASE)
# The parser drops processing instructions (<?xml-stylesheet href=...?>): they are refused on the raw bytes.
# Only an XML declaration at the very start is allowed.
_XML_DECLARATION = re.compile(rb"\A(?:\xef\xbb\xbf)?\s*<\?xml\s[^?]*\?>")
XML_NS = "http://www.w3.org/XML/1998/namespace"


class PillowInspector:
    def inspect(self, data: bytes) -> Inspected:
        for matches, fmt, content_type, ext in _RASTER:
            if matches(data):
                width, height = _decode(data, fmt)
                return Inspected(content_type, ext, width, height)
        if data.lstrip(b"\xef\xbb\xbf \t\r\n").startswith(b"<"):
            check_svg(data)
            return Inspected("image/svg+xml", "svg", None, None)
        raise UnsupportedMediaError


def _decode(data: bytes, fmt: str) -> tuple[int, int]:
    """Fully decodes the image: a header alone does not prove the file is whole."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data), formats=[fmt]) as img:
                if img.width * img.height > MAX_PIXELS:
                    raise CorruptImageError(f"images may have at most {MAX_PIXELS} pixels")
                img.load()
                return img.width, img.height
    except CorruptImageError:
        raise
    except (Image.DecompressionBombWarning, Image.DecompressionBombError) as exc:
        raise CorruptImageError(f"images may have at most {MAX_PIXELS} pixels") from exc
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise CorruptImageError("the image is truncated or damaged") from exc


def check_svg(data: bytes) -> None:
    """Allowlist check: SVG elements we know, no scripts, events, styles or references outside the file."""
    declaration = _XML_DECLARATION.match(data)
    if b"<?" in data[declaration.end() if declaration else 0 :]:
        raise UnsafeSvgError("processing instructions are not allowed")
    try:
        root = fromstring(data, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except DefusedXmlException as exc:
        raise UnsafeSvgError("DOCTYPE and entities are not allowed") from exc
    except ParseError as exc:
        raise UnsafeSvgError("the SVG is not well-formed XML") from exc
    if root.tag != f"{{{SVG_NS}}}svg":
        raise UnsupportedMediaError
    for element in root.iter():
        _check_element(element)


def _check_element(element: Element) -> None:
    ns, _, name = element.tag.rpartition("}")
    if ns.lstrip("{") != SVG_NS or name not in ALLOWED_SVG_ELEMENTS:
        raise UnsafeSvgError(f"<{name}> is not allowed (export a plain SVG without {name})")
    for attr, value in element.attrib.items():
        attr_ns, _, attr_name = attr.rpartition("}")
        if attr_name.lower().startswith("on"):
            raise UnsafeSvgError(f"event attributes like {attr_name} are not allowed")
        if attr_ns.lstrip("{") == XML_NS and attr_name == "base":
            raise UnsafeSvgError("xml:base is not allowed")
        if "\\" in value:  # CSS escapes could spell url( past the check below
            raise UnsafeSvgError(f"backslashes in {attr_name} are not allowed")
        if attr_name == "href" and attr_ns.lstrip("{") in {"", XLINK_NS} and not value.startswith("#"):
            raise UnsafeSvgError("links may only point inside the file (#id)")
        if any(not ref.strip().startswith("#") for ref in _URL_REF.findall(value)):
            raise UnsafeSvgError("url() may only point inside the file (#id)")
        if _BAD_VALUE.search(value):
            raise UnsafeSvgError(f"the value of {attr_name} is not allowed")
