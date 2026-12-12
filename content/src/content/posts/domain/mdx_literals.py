"""Recognises MDX expressions that are plain data, so a post cannot run code when the site builds.

MDX evaluates every `{...}` as JavaScript at build time. The site's components need data props
(`items={[{ title: 'x' }]}`), so instead of banning braces, an expression may hold only literals:
strings (template strings without `${}`, also tagged String.raw), numbers, true/false/null, arrays and
objects of those, and comments.
"""

import re
from collections.abc import Callable

_NUMBER = re.compile(r"-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")
_IDENTIFIER = re.compile(r"[A-Za-z_$][\w$]*")
_KEYWORDS = frozenset({"true", "false", "null"})
RAW_TAG = "String.raw`"


class NotLiteralError(ValueError):
    pass


_JS_ESCAPE = re.compile(r"\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)", re.DOTALL)
_SIMPLE_ESCAPES = {"n": "\n", "t": "\t", "r": "\r", "b": "\b", "f": "\f", "v": "\v", "0": "\0"}


def _js_unescape(raw: str) -> str:
    """The value a JavaScript string literal evaluates to (\\u006a is j), for checking URLs in it."""

    def one(m: re.Match[str]) -> str:
        esc = m.group(1)
        if esc.startswith("u{"):
            return chr(min(int(esc[2:-1], 16), 0x10FFFF))
        if esc[0] in "ux" and len(esc) > 1:
            return chr(int(esc[1:], 16))
        return _SIMPLE_ESCAPES.get(esc, esc)

    return _JS_ESCAPE.sub(one, raw)


class _Parser:
    def __init__(self, text: str, pos: int) -> None:
        self.text = text
        self.pos = pos
        self.strings: list[str] = []

    def peek(self) -> str:
        return self.text[self.pos] if self.pos < len(self.text) else ""

    def expect(self, char: str) -> None:
        if self.peek() != char:
            raise NotLiteralError(f"expected {char!r}")
        self.pos += 1

    def skip(self) -> None:
        """Whitespace and JavaScript comments."""
        while self.pos < len(self.text):
            if self.text[self.pos].isspace():
                self.pos += 1
            elif self.text.startswith("/*", self.pos):
                end = self.text.find("*/", self.pos + 2)
                if end < 0:
                    raise NotLiteralError("unclosed comment")
                self.pos = end + 2
            elif self.text.startswith("//", self.pos):
                end = self.text.find("\n", self.pos)
                self.pos = len(self.text) if end < 0 else end
            else:
                return

    def expression(self) -> int:
        """At `{`; returns the index just after the matching `}`."""
        self.expect("{")
        self.skip()
        if self.peek() != "}":  # `{}` and `{/* comment */}` are fine
            self.value()
            self.skip()
        self.expect("}")
        return self.pos

    def value(self) -> None:
        char = self.peek()
        if char in {'"', "'"}:
            self.string(char)
        elif char == "`":
            self.template()
        elif self.text.startswith(RAW_TAG, self.pos):  # String.raw`\frac{a}{b}`: LaTeX without escaping
            self.pos += len(RAW_TAG) - 1
            self.template(raw=True)
        elif char == "[":
            self.sequence("[", "]", self.value)
        elif char == "{":
            self.sequence("{", "}", self.entry)
        elif number := _NUMBER.match(self.text, self.pos):
            self.pos = number.end()
        elif (word := _IDENTIFIER.match(self.text, self.pos)) and word.group() in _KEYWORDS:
            self.pos = word.end()
        else:
            raise NotLiteralError("only strings, numbers, true/false/null, arrays and objects are allowed")

    def string(self, quote: str) -> None:
        start = self.pos = self.pos + 1
        while (char := self.peek()) != quote:
            if char in {"", "\n"}:
                raise NotLiteralError("unclosed string")
            self.pos += 2 if char == "\\" else 1
        self.strings.append(_js_unescape(self.text[start : self.pos]))
        self.pos += 1

    def template(self, *, raw: bool = False) -> None:
        start = self.pos = self.pos + 1
        while (char := self.peek()) != "`":
            if char == "":
                raise NotLiteralError("unclosed template string")
            if self.text.startswith("${", self.pos):
                raise NotLiteralError("${...} runs code")
            self.pos += 2 if char == "\\" else 1
        body = self.text[start : self.pos]
        self.strings.append(body if raw else _js_unescape(body))
        self.pos += 1

    def entry(self) -> None:
        """An object property: `key: value` with an identifier or string key."""
        char = self.peek()
        if char in {'"', "'"}:
            self.string(char)
        elif key := _IDENTIFIER.match(self.text, self.pos):
            self.pos = key.end()
        else:
            raise NotLiteralError("object keys must be names or strings")
        self.skip()
        self.expect(":")
        self.skip()
        self.value()

    def sequence(self, open_: str, close: str, item: Callable[[], None]) -> None:
        """`[a, b,]` or `{k: v, }`: items separated by commas, a trailing comma allowed."""
        self.expect(open_)
        self.skip()
        while self.peek() != close:
            item()
            self.skip()
            if self.peek() == ",":
                self.pos += 1
                self.skip()
            elif self.peek() != close:
                raise NotLiteralError(f"expected ',' or {close!r}")
        self.pos += 1


def literal_expression(text: str, start: int) -> tuple[int, list[str]]:
    """`text[start]` is `{`. Returns the index after its `}` and the values of the strings inside (so URLs in
    props can be checked), or raises NotLiteralError."""
    parser = _Parser(text, start)
    end = parser.expression()
    return end, parser.strings
