import assert from 'node:assert/strict';
import test from 'node:test';
import { BodyRefusedError, prepareBody, type RenderNode } from '../src/lib/mdx/prepare.ts';

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

function refusal(source: string): string[] {
  try {
    prepareBody(source);
  } catch (error) {
    assert.ok(error instanceof BodyRefusedError, `expected a refusal, got ${error}`);
    return error.problems;
  }
  assert.fail(`expected ${JSON.stringify(source)} to be refused`);
}

function html(nodes: RenderNode[]): string {
  return nodes.map((node) => (node.type === 'html' ? node.html : `[${node.type}]`)).join('');
}

test('renders Markdown with GFM and smart punctuation to one HTML chunk', () => {
  const { nodes } = prepareBody(
    'A "quote" -- and **bold** text.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done',
  );
  assert.equal(nodes.length, 1);
  const out = html(nodes);
  assert.match(out, /<p>A “quote” – and <strong>bold<\/strong> text.<\/p>/);
  assert.match(out, /<table>/);
  assert.match(out, /type="checkbox"/);
});

test('gives headings unique GitHub-style ids and lists them', () => {
  const { nodes, headings } = prepareBody('## Hello *world*\n\n### Hello world\n\n## Hello world');
  assert.deepEqual(headings, [
    { depth: 2, slug: 'hello-world', text: 'Hello world' },
    { depth: 3, slug: 'hello-world-1', text: 'Hello world' },
    { depth: 2, slug: 'hello-world-2', text: 'Hello world' },
  ]);
  assert.match(html(nodes), /<h2 id="hello-world">Hello <em>world<\/em><\/h2>/);
});

test('turns fenced code into code nodes with language and meta', () => {
  const { nodes } = prepareBody('Intro\n\n```ts title="a.ts" {2}\nconst a = 1;\n```\n\n`inline`');
  assert.deepEqual(plain(nodes[1]), {
    type: 'code',
    code: 'const a = 1;',
    lang: 'ts',
    meta: 'title="a.ts" {2}',
  });
  assert.match(html(nodes.slice(2)), /<code>inline<\/code>/);
});

test('reads literal props from the tree and keeps component children', () => {
  const { nodes } = prepareBody(
    `<Callout tone="tip" title='T' open>\n  Inner **bold** and <InlineMath latex={String.raw\`\\frac{a}{b}\`} />\n</Callout>\n\n<KeyTakeaways title="K" items={['a', 'b',]} />`,
  );
  const [callout, , takeaways] = nodes;
  assert.equal(callout?.type, 'component');
  assert.ok(callout?.type === 'component');
  assert.equal(callout.name, 'Callout');
  assert.deepEqual(plain(callout.props), { tone: 'tip', title: 'T', open: true });
  assert.equal(callout.children[0]?.type, 'html');
  const math = callout.children.find((child) => child.type === 'component');
  assert.ok(math?.type === 'component');
  assert.deepEqual(plain(math.props), { latex: '\\frac{a}{b}' });
  assert.ok(takeaways?.type === 'component');
  assert.deepEqual(plain(takeaways.props), { title: 'K', items: ['a', 'b'] });
});

test('safe lowercase HTML is kept and wraps component children', () => {
  const { nodes } = prepareBody(
    '<div className="note" aria-label="x">\n  <Callout title="T">Hi</Callout>\n</div>\n\n<details><summary>More</summary>Text</details>',
  );
  const out = html(nodes);
  assert.match(out, /^<div class="note" aria-label="x">\[component\]<\/div>/);
  assert.match(out, /<details><summary>More<\/summary>Text<\/details>/);
});

test('literal and comment expressions render as text or nothing', () => {
  const { nodes } = prepareBody('Count: {42} {"items"} {/* note */}');
  assert.equal(html(nodes), '<p>Count: 42 items </p>');
});

test('lazy-loads body images', () => {
  const { nodes } = prepareBody('![A chart](https://media.sayedstack.com/a.png)');
  assert.match(
    html(nodes),
    /<img src="https:\/\/media.sayedstack.com\/a.png" alt="A chart" loading="lazy" decoding="async">/,
  );
});

test('refuses import and export', () => {
  assert.match(refusal("import X from 'x'\n\nText").join(), /import/);
  assert.match(refusal('export const a = 1').join(), /import/);
});

test('refuses expressions that are not data', () => {
  assert.match(refusal('Hello {name}').join(), /data/);
  assert.match(refusal('{alert(1)}').join(), /data/);
  assert.match(refusal('<Callout title={title}>x</Callout>').join(), /data/);
  assert.match(refusal('<Callout title={`${x}`}>x</Callout>').join(), /data/);
  assert.match(refusal('<Callout {...props}>x</Callout>').join(), /spread/);
  assert.match(refusal('{["a", "b"]}').join(), /data/);
});

test('refuses unknown components, member names and unsafe tags', () => {
  assert.match(refusal('<Evil />').join(), /Evil/);
  assert.match(refusal('<Callout.Inner />').join(), /Callout.Inner/);
  assert.match(refusal('<script>alert(1)</script>').join(), /script/);
  assert.match(refusal('<iframe src="https://x" />').join(), /iframe/);
  assert.match(refusal('<form action="/x" />').join(), /form/);
  assert.match(refusal('<x:y />').join(), /x:y/);
});

test('refuses event attributes and javascript: URLs anywhere', () => {
  assert.match(refusal('<div onClick="x">a</div>').join(), /event/);
  assert.match(refusal('<a href="&#106;avascript:alert(1)">a</a>').join(), /javascript/);
  assert.match(refusal('[a](javascript:alert(1))').join(), /javascript/);
  assert.match(refusal('[a][r]\n\n[r]: vbscript:x').join(), /javascript/);
  assert.match(
    refusal(
      `<Sources title="S" items={[{ title: 'x', url: ' JaVa\\tscript:alert(1)' }]} />`,
    ).join(),
    /javascript/,
  );
});

test('refuses a body the parser cannot read', () => {
  assert.match(refusal('<Callout title="T">\n\nunclosed').join(), /parse/i);
});

test('every problem is reported with its line', () => {
  const problems = refusal('Line one {a}\n\n<Evil />');
  assert.equal(problems.length, 2);
  assert.match(problems[0]!, /^Line 1:/);
  assert.match(problems[1]!, /^Line 3:/);
});
