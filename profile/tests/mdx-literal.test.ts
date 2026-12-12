import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLiteral, NotLiteralError } from '../src/lib/mdx/literal.ts';

// Parsed objects have no prototype; compare their plain JSON shape.
const plain = (source: string) => JSON.parse(JSON.stringify(parseLiteral(source)));

test('reads strings, numbers, booleans and null', () => {
  assert.equal(parseLiteral(`'it\\'s'`), "it's");
  assert.equal(parseLiteral('"line\\nbreak \\u0041\\x42"'), 'line\nbreak AB');
  assert.equal(parseLiteral('42'), 42);
  assert.equal(parseLiteral('-3.5e2'), -350);
  assert.equal(parseLiteral('.5'), 0.5);
  assert.equal(parseLiteral('true'), true);
  assert.equal(parseLiteral('false'), false);
  assert.equal(parseLiteral('null'), null);
});

test('reads arrays and objects with trailing commas and comments', () => {
  assert.deepEqual(
    plain(`[
      // a comment
      { title: 'A', 'quoted-key': 1, "dq": [true, null,], },
      /* block */ 'b',
    ]`),
    [{ title: 'A', 'quoted-key': 1, dq: [true, null] }, 'b'],
  );
  assert.deepEqual(plain('{}'), {});
  assert.deepEqual(parseLiteral('[]'), []);
});

test('reads template strings and String.raw without substitutions', () => {
  assert.equal(parseLiteral('`multi\nline \\` tick`'), 'multi\nline ` tick');
  assert.equal(parseLiteral('String.raw`\\frac{a}{b}`'), '\\frac{a}{b}');
});

test('an empty or comment-only expression has no value', () => {
  assert.equal(parseLiteral(''), undefined);
  assert.equal(parseLiteral('  /* note */  '), undefined);
});

test('refuses anything that is not plain data', () => {
  for (const source of [
    'alert(1)',
    'a',
    '1 + 1',
    '`${x}`',
    'String.raw`${x}`',
    '[...items]',
    '{ ...rest }',
    '{ [key]: 1 }',
    '{ a }',
    '{ a() {} }',
    '() => 1',
    'undefined',
    'NaN',
    '-Infinity',
    'new Date()',
    'globalThis',
    "'unclosed",
    '/* unclosed',
    '[1, 2',
    '1 2',
    "'a' 'b'",
    '0x10',
    'true; alert(1)',
    'import("x")',
    '{ __proto__: { polluted: true } }',
  ]) {
    assert.throws(() => parseLiteral(source), NotLiteralError, source);
  }
});

test('object values are plain records without inherited keys', () => {
  const value = parseLiteral('{ toString: "x" }') as Record<string, unknown>;
  assert.equal(Object.getPrototypeOf(value), null);
  assert.equal(value.toString, 'x');
});
