from content.platform.settings import DEFAULT_MDX_COMPONENTS
from content.posts.domain.mdx import check_mdx, has_h1, reading_minutes


def codes(body: str) -> list[str]:
    return [p.code for p in check_mdx(body, DEFAULT_MDX_COMPONENTS)]


def test_known_components_allowed() -> None:
    assert codes('<Callout type="note">Hi</Callout>\n<Steps>\n</Steps>\n') == []


def test_import_and_export_rejected() -> None:
    assert codes("import Callout from '../x.astro';\n") == ["mdx-import-export"]
    assert codes("export const meta = {}\n") == ["mdx-import-export"]


def test_code_fences_and_inline_code_are_ignored() -> None:
    body = "```mdx\nimport X from 'y'\n<Evil />\n```\nUse `<Evil>` like `import x`.\n~~~\n<script>\n~~~\n"
    assert codes(body) == []


def test_unknown_component_reported_once() -> None:
    problems = check_mdx("<Evil />\n<Evil />\n", DEFAULT_MDX_COMPONENTS)
    assert [p.code for p in problems] == ["mdx-unknown-component"]
    assert "Evil" in problems[0].message


def test_dangerous_html_rejected() -> None:
    assert codes("<script>alert(1)</script>\n") == ["mdx-forbidden-tag"]
    assert codes("<IFRAME src=x></IFRAME>\n") == ["mdx-forbidden-tag"]
    assert codes("<style>body{}</style>\n") == ["mdx-forbidden-tag"]


def test_unclosed_fence_hides_the_rest() -> None:
    assert codes("```\n<Evil />\n") == []


def test_h1_detection_ignores_code() -> None:
    assert has_h1("# Title\n")
    assert not has_h1("## Section\n```\n# comment\n```\n")


def test_reading_minutes() -> None:
    assert reading_minutes("") == 1
    assert reading_minutes("word " * 450) == 2
    assert reading_minutes("word " * 225 + "\n```\n" + "code " * 450 + "\n```\n") == 2


def test_literal_props_and_comments_are_allowed() -> None:
    body = """<Equation latex={String.raw`\\frac{a}{b}`} />
<Steps
  items={[
    { title: 'Collect traces', description: "Sample real executions." },
    { title: `Review`, done: true, weight: -1.5, extra: null, },
  ]}
/>
{/* a note for later */}
Escaped \\{braces\\} are text.
```ts title="agent.ts" {2} ins={4}
const x = { a: run() }
```
Inline `{fetch(url)}` is code.
"""
    assert codes(body) == []


def test_expressions_that_run_code_are_rejected() -> None:
    for body in (
        "{process.env.SECRET}\n",
        "Total: {1 + 1}\n",
        '<Steps items={[{ title: fetch("https://x.example") }]} />\n',
        "<Callout {...props}>Hi</Callout>\n",
        "<Steps items={[`${secret}`]} />\n",
        "<Equation latex={String.raw`${secret}`} />\n",
        "<Equation latex={String.rawx`a`} />\n",
        "{(() => { throw new Error() })()}\n",
        "{unclosed\n",
    ):
        assert codes(body) == ["mdx-expression"], body


def test_expression_problem_names_its_line() -> None:
    (problem,) = check_mdx("Fine.\n\n{window.alert(1)}\n", DEFAULT_MDX_COMPONENTS)
    assert problem.message.startswith("Line 3:")


def test_event_attributes_and_javascript_urls_are_rejected() -> None:
    assert codes('<img src="/x.png" onerror="alert(1)" />\n') == ["mdx-unsafe-html"]
    assert codes("[click](javascript:alert(1))\n") == ["mdx-unsafe-html"]
    assert codes('<a href="JavaScript:void(0)">x</a>\n') == ["mdx-unsafe-html"]
    assert codes("Words like online= or ongoing are fine.\n") == []


def test_review_bypasses_are_closed() -> None:
    """Each case passed the first checker but runs code once MDX compiles it (whole-branch review)."""
    cases = {
        "a ` b {globalThis.process.exit(7)} c ``z``\n": "mdx-expression",  # same-length closer
        "a ` b\n\n{globalThis.x()}\n\nsee `x`\n": "mdx-expression",  # code spans end at a blank line
        "    ```\n```\n{evil()}\n```\n": "mdx-expression",  # MDX fences may be indented any amount
        "```x`\n{evil()}\n```\n": "mdx-expression",  # a backtick in the info string: not a fence
        '<a href={"javascript:alert(1)"}>x</a>\n': "mdx-unsafe-html",
        '<a href={"\\u006aavascript:x"}>x</a>\n': "mdx-unsafe-html",
        '<a href="java\tscript:alert(1)">x</a>\n': "mdx-unsafe-html",
        "[x](&#106;avascript:alert(1))\n": "mdx-unsafe-html",
        "[x]: javascript\\:alert(1)\n": "mdx-unsafe-html",
        '<img alt="a>b" onerror="alert(1)" src="x" />\n': "mdx-unsafe-html",
        '<LinkCard items={[{ href: "javascript:x" }]} />\n': "mdx-unsafe-html",
        '<base href="https://evil.example/" />\n': "mdx-forbidden-tag",
        '<form action="https://evil.example"><input /></form>\n': "mdx-forbidden-tag",
        '<object data="x.swf"></object>\n': "mdx-forbidden-tag",
    }
    for body, code in cases.items():
        assert code in codes(body), body


def test_plain_html_and_prose_stay_allowed() -> None:
    body = (
        'A <strong>bold</strong> claim, <a href="https://example.com">a link</a> and <br />.\n\n'
        "a < b and c > d.\n\n"
        "[docs](https://example.com/a_(b)) and ![chart](/images/x.png).\n"
    )
    assert codes(body) == []


def test_fences_inside_lists_and_quotes_follow_their_container() -> None:
    """Found by compiling fuzzed input with the site's MDX compiler: a fence opened in a list item or quote
    ends with it, and what follows runs."""
    for body in (
        "1. ```\n   x\n   ```\n{EVIL()}\n",  # the item's closing fence is not a new opening fence
        "- item\n  ```\n{EVIL()}\n  ```\n",  # a line outdented from the item ends the item and its fence
        "> ```\n{EVIL()}\n```\n",  # no `>`: the quote, and its fence, ended
    ):
        assert "mdx-expression" in codes(body), body
    assert codes("- item\n\n  ```js\n  const x = {a: f()}\n  ```\n") == []
    assert codes("> ```js\n> const x = {a: f()}\n> ```\n") == []


def test_overlapping_link_destinations_are_all_checked() -> None:
    assert "mdx-unsafe-html" in codes("[`]([x]( javascript:EVIL() ))\n")
