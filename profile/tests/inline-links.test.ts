import assert from 'node:assert/strict';
import test from 'node:test';
import { parseInlineLinks, stripInlineLinks } from '../src/lib/inline-links.ts';

test('splits copy into text and site links', () => {
  assert.deepEqual(parseInlineLinks('I [write](/blog) and [work](/experience).'), [
    { text: 'I ' },
    { text: 'write', href: '/blog' },
    { text: ' and ' },
    { text: 'work', href: '/experience' },
    { text: '.' },
  ]);
});

test('leaves plain copy and external links as text', () => {
  assert.deepEqual(parseInlineLinks('No links here.'), [{ text: 'No links here.' }]);
  assert.deepEqual(parseInlineLinks('[x](https://example.com)'), [
    { text: '[x](https://example.com)' },
  ]);
});

test('strips link markup for meta descriptions', () => {
  assert.equal(stripInlineLinks('I [write](/blog) here.'), 'I write here.');
});
