"""MDX guard rails (ADR 0011) and text measures that need to know where code is.

The checks follow how MDX (micromark with indented code off) reads a body, and where the two could differ they
err towards refusing: something treated as prose here is checked, something treated as code is not. The site's
build is the second layer (architecture/projects/05-site.md).
"""

import html
import re
from collections.abc import Iterator
from dataclasses import dataclass, field

from content.posts.domain.errors import FieldProblem
from content.posts.domain.mdx_literals import NotLiteralError, literal_expression

# Fences: MDX turns indented code off, so a fence may be indented any amount. A backtick fence's info string
# may not contain a backtick (then the line is a paragraph); a closing fence carries nothing after it.
_FENCE_CLOSE = re.compile(r"^[ \t]*(`{3,}|~{3,})[ \t]*$")
_IMPORT_EXPORT = re.compile(r"^\s*(import|export)\b")
_H1 = re.compile(r"^#\s")
_BACKTICKS = re.compile(r"`+")
_TAG_NAME = re.compile(r"[A-Za-z][\w.:-]*")
_ATTR_NAME = re.compile(r"[^\s=/>{}\"'<]+")
_UNQUOTED_VALUE = re.compile(r"[^\s>]+")
_LINK_DESTINATION = re.compile(r"\]\((?=\s*(?:<([^>\n]*)>|([^\s)]*)))")  # lookahead: nested links overlap
_REFERENCE_DEFINITION = re.compile(r"^[ \t]*\[[^\]\n]+\]:[ \t]*(?:<([^>\n]*)>|(\S+))", re.MULTILINE)
_MARKDOWN_ESCAPE = re.compile(r"\\([!-/:-@\[-`{-~])")
_INVISIBLE = re.compile(r"[\x00-\x20\x7f]")

SCRIPT_TAGS = frozenset({"script", "style", "iframe"})
# Lowercase tags become real HTML elements. Formatting and media only: no base, form, object, embed, meta,
# link, frame... which could redirect, submit or load active content.
SAFE_HTML_TAGS = frozenset(
    {
        "a", "abbr", "b", "blockquote", "br", "caption", "cite", "code", "col", "colgroup", "dd", "del",
        "details", "dfn", "div", "dl", "dt", "em", "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6",
        "hr", "i", "img", "ins", "kbd", "li", "mark", "ol", "p", "picture", "pre", "q", "s", "samp", "small",
        "source", "span", "strong", "sub", "summary", "sup", "table", "tbody", "td", "tfoot", "th", "thead",
        "time", "tr", "u", "ul", "var", "wbr",
    }
)  # fmt: skip
_DANGEROUS_SCHEMES = ("javascript:", "vbscript:")

WORDS_PER_MINUTE = 225


_QUOTE_MARKER = re.compile(r" {0,3}> ?")
_LIST_MARKER = re.compile(r" {0,3}(?:[-*+]|\d{1,9}[.)])(?: +|$)")
_FENCE_RUN = re.compile(r"(`{3,}|~{3,})(.*)$")


@dataclass(frozen=True, slots=True)
class _Fence:
    """An open fence and the container prefix each of its lines must carry: ('>', 0) for a block quote,
    ('', n) for n columns of indentation (a list item, or the opener's own indent)."""

    run: str
    steps: tuple[tuple[str, int], ...]
    own_indent: int = 0  # the opener's indentation, when no list or quote marker explains it

    def continues(self, line: str) -> str | None:
        """The line with its container prefix removed, or None if the line leaves the container (which
        ends the fence too, as Markdown does)."""
        rest = line
        for kind, width in self.steps:
            if kind == ">":
                quote = _QUOTE_MARKER.match(rest)
                if quote is None:
                    return None
                rest = rest[quote.end() :]
            elif rest.strip():
                if len(rest) - len(rest.lstrip(" ")) < width:
                    return None
                rest = rest[width:]
        if (
            not rest.strip()
            and any(kind == ">" for kind, _ in self.steps)
            and not line.lstrip().startswith(">")
        ):
            return None  # a blank line ends a block quote
        return rest

    def outdented(self, rest: str) -> bool:
        """At top level any line may close an indented fence; inside a list item opened on an earlier line,
        a line indented less than the opener ends the item instead. Such a line is ambiguous."""
        return bool(rest.strip()) and len(rest) - len(rest.lstrip(" ")) < self.own_indent


def _opening_fence(line: str) -> _Fence | None:
    """A fence opener, possibly after block quote and list markers. The opener's own indentation becomes a
    required indentation for its lines: a top-level indented fence with outdented lines is then checked as
    prose, never the other way round."""
    steps: list[tuple[str, int]] = []
    rest = line
    while True:
        if quote := _QUOTE_MARKER.match(rest):
            steps.append((">", 0))
            rest = rest[quote.end() :]
        elif (item := _LIST_MARKER.match(rest)) and _FENCE_RUN.match(rest[item.end() :].lstrip(" ")):
            steps.append(("", item.end()))
            rest = rest[item.end() :]
        else:
            break
    indent = len(rest) - len(rest.lstrip(" "))
    run = _FENCE_RUN.match(rest[indent:])
    if run is None or (run.group(1)[0] == "`" and "`" in run.group(2)):
        return None  # a backtick fence's info string may not contain a backtick
    return _Fence(run.group(1), tuple(steps), own_indent=indent)


def _lines(body: str) -> Iterator[tuple[str, bool]]:
    """Yields (line, inside_code_fence). MDX turns indented code off, so fences may be indented any amount;
    an unclosed fence runs to the end of its container, as in Markdown."""
    fence: _Fence | None = None
    for raw in body.split("\n"):
        line = raw.expandtabs(4)
        if fence is not None:
            rest = fence.continues(line)
            if rest is not None and fence.outdented(rest):
                # Ambiguous (a closing fence, or the end of an unseen list item): check this line and what
                # follows as prose, and do not read this line as a new opener.
                fence = None
                yield raw, False
                continue
            if rest is not None:
                closing = _FENCE_CLOSE.match(rest)
                if (
                    closing
                    and closing.group(1)[0] == fence.run[0]
                    and len(closing.group(1)) >= len(fence.run)
                ):
                    fence = None
                yield raw, True
                continue
            fence = None  # the container ended, and the fence with it: read this line afresh
        fence = _opening_fence(line)
        yield raw, fence is not None


def is_dangerous_url(value: str) -> bool:
    """True for javascript: and vbscript: URLs however they are disguised: entities, Markdown escapes, and
    the whitespace and control characters browsers ignore."""
    plain = _MARKDOWN_ESCAPE.sub(r"\1", html.unescape(value))
    return _INVISIBLE.sub("", plain).lower().startswith(_DANGEROUS_SCHEMES)


@dataclass
class _Scan:
    prose: str
    allowed_components: frozenset[str]
    problems: list[tuple[int, FieldProblem]] = field(default_factory=list)
    unknown: list[str] = field(default_factory=list)
    code_spans: list[tuple[int, int]] = field(default_factory=list)

    def problem(self, at: int, code: str, message: str) -> None:
        line = self.prose.count("\n", 0, at) + 1
        self.problems.append((at, FieldProblem("body_mdx", code, f"Line {line}: {message}")))

    def run(self) -> None:
        text, i = self.prose, 0
        while i < len(text):
            char = text[i]
            if char == "\\":  # an escaped character is text: \{ and \< are how to write them
                i += 2
            elif char == "`":
                i = self.code_span(i)
            elif char == "{":
                i = self.expression(i)
            elif char == "<" and i + 1 < len(text) and (text[i + 1].isalpha() or text[i + 1] == "/"):
                i = self.tag(i)
            else:
                i += 1

    def code_span(self, start: int) -> int:
        """A run of n backticks opens inline code only if a run of exactly n closes it; otherwise the
        backticks are text. Markdown lets a code span continue onto the next lines of a paragraph, but in
        MDX a line starting with `{` or `<` ends the paragraph. Ending spans at the line end is the safe
        approximation: a multi-line span is then checked as prose."""
        run = _BACKTICKS.match(self.prose, start)
        assert run is not None
        n = len(run.group())
        line_end = self.prose.find("\n", run.end())
        limit = len(self.prose) if line_end < 0 else line_end
        for candidate in _BACKTICKS.finditer(self.prose, run.end(), limit):
            if len(candidate.group()) == n:
                self.code_spans.append((start, candidate.end()))
                return candidate.end()
        return run.end()

    def expression(self, start: int) -> int:
        try:
            end, strings = literal_expression(self.prose, start)
        except NotLiteralError as exc:
            self.problem(
                start, "mdx-expression", f"{{...}} may hold only data ({exc}). Write \\{{ for a brace."
            )
            return _after_braces(self.prose, start)
        for value in strings:
            if is_dangerous_url(value):
                self.problem(start, "mdx-unsafe-html", "javascript: links are refused.")
        return end

    def tag(self, start: int) -> int:
        text = self.prose
        i = start + 1
        closing = text[i] == "/"
        if closing:
            i += 1
        name_match = _TAG_NAME.match(text, i)
        if name_match is None:
            return i
        name = name_match.group()
        i = name_match.end()
        if not closing:
            self.check_tag_name(start, name)
        while i < len(text):
            while i < len(text) and text[i].isspace():
                i += 1
            if text.startswith("/>", i):
                return i + 2
            if i >= len(text) or text[i] == ">":
                return i + 1
            if text[i] == "{":  # `{...props}`: an expression in attribute position
                i = self.expression(i)
                continue
            attr = _ATTR_NAME.match(text, i)
            if attr is None:
                i += 1
                continue
            i = attr.end()
            if attr.group().lower().startswith("on"):
                self.problem(start, "mdx-unsafe-html", f"event attributes like {attr.group()}= are refused.")
            while i < len(text) and text[i] in " \t\n":
                i += 1
            if i < len(text) and text[i] == "=":
                i = self.attribute_value(start, i + 1)
        return i

    def attribute_value(self, tag_start: int, i: int) -> int:
        text = self.prose
        while i < len(text) and text[i].isspace():
            i += 1
        if i >= len(text):
            return i
        if text[i] in "\"'":
            end = text.find(text[i], i + 1)
            end = len(text) if end < 0 else end
            value, i = text[i + 1 : end], end + 1
        elif text[i] == "{":
            return self.expression(i)
        else:
            unquoted = _UNQUOTED_VALUE.match(text, i)
            assert unquoted is not None
            value, i = unquoted.group(), unquoted.end()
        if is_dangerous_url(value):
            self.problem(tag_start, "mdx-unsafe-html", "javascript: links are refused.")
        return i

    def check_tag_name(self, at: int, name: str) -> None:
        if name.lower() in SCRIPT_TAGS:
            self.problem(at, "mdx-forbidden-tag", "script, style and iframe tags are not allowed.")
        elif name[0].isupper():
            base = name.split(".", maxsplit=1)[0]
            if base not in self.allowed_components and base not in self.unknown:
                self.unknown.append(base)
        elif name.lower() not in SAFE_HTML_TAGS:
            self.problem(
                at, "mdx-forbidden-tag", f"<{name}> is not an allowed HTML tag (write \\< for a literal <)."
            )

    def links(self) -> None:
        """Markdown link and image destinations, outside inline code."""
        chars = list(self.prose)
        for start, end in self.code_spans:
            chars[start:end] = " " * (end - start)
        text = "".join(chars)
        for pattern in (_LINK_DESTINATION, _REFERENCE_DEFINITION):
            for match in pattern.finditer(text):
                if is_dangerous_url(match.group(1) or match.group(2) or ""):
                    self.problem(match.start(), "mdx-unsafe-html", "javascript: links are refused.")


def check_mdx(body: str, allowed_components: frozenset[str]) -> list[FieldProblem]:
    """Refuses what would run code in the site build or in readers' browsers, or break the build: imports and
    exports, expressions that are not data, script-like and unlisted HTML tags, event attributes,
    javascript: links, and components the site does not provide. Code (fenced or inline) is ignored."""
    lines = list(_lines(body))
    problems = [
        FieldProblem(
            "body_mdx",
            "mdx-import-export",
            f"Line {number}: import/export is not allowed; the site adds component imports.",
        )
        for number, (line, in_code) in enumerate(lines, start=1)
        if not in_code and _IMPORT_EXPORT.match(line)
    ]
    scan = _Scan("\n".join("" if in_code else line for line, in_code in lines), allowed_components)
    scan.run()
    scan.links()
    problems += [p for _, p in sorted(scan.problems, key=lambda item: item[0])]
    if scan.unknown:
        problems.append(
            FieldProblem(
                "body_mdx",
                "mdx-unknown-component",
                f"Unknown components: {', '.join(scan.unknown)}. "
                f"Allowed: {', '.join(sorted(allowed_components))}.",
            )
        )
    return problems


def _after_braces(text: str, start: int) -> int:
    """Index after the `}` that balances `text[start]`, or the end: where to resume after a bad expression."""
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                return i + 1
    return len(text)


def has_h1(body: str) -> bool:
    return any(_H1.match(line) for line, in_code in _lines(body) if not in_code)


def reading_minutes(body: str) -> int:
    """Prose counts fully; code counts half (it is skimmed or copied, not read word by word)."""
    prose = code = 0
    for line, in_code in _lines(body):
        if in_code:
            code += len(line.split())
        else:
            prose += len(line.split())
    return max(1, round((prose + code / 2) / WORDS_PER_MINUTE))
