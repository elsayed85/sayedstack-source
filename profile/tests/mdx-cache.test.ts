import assert from 'node:assert/strict';
import test from 'node:test';
import { BodyCache, bodyCacheKey } from '../src/lib/mdx/cache.ts';

const entry = (html: string) => ({ html, headings: [] });

test('the key changes with the body and the post', () => {
  assert.equal(bodyCacheKey('a', 'body'), bodyCacheKey('a', 'body'));
  assert.notEqual(bodyCacheKey('a', 'body'), bodyCacheKey('a', 'body!'));
  assert.notEqual(bodyCacheKey('a', 'body'), bodyCacheKey('b', 'body'));
});

test('returns what was stored and evicts the least recently used past the byte limit', () => {
  const cache = new BodyCache(50); // two 20-byte entries fit, three do not
  cache.set('a', entry('x'.repeat(10)));
  cache.set('b', entry('y'.repeat(10)));
  assert.equal(cache.get('a')?.html, 'x'.repeat(10)); // a is now the most recent
  cache.set('c', entry('z'.repeat(10)));
  assert.equal(cache.get('b'), undefined);
  assert.ok(cache.get('a'));
  assert.ok(cache.get('c'));
});

test('an entry larger than the whole cache is not stored', () => {
  const cache = new BodyCache(5);
  cache.set('big', entry('x'.repeat(10)));
  assert.equal(cache.get('big'), undefined);
  assert.equal(cache.size, 0);
});

test('a new version of a post replaces the old one', () => {
  const cache = new BodyCache(1000);
  cache.set(bodyCacheKey('post', 'v1'), entry('one'), 'post');
  cache.set(bodyCacheKey('post', 'v2'), entry('two'), 'post');
  assert.equal(cache.size, 1);
  assert.equal(cache.get(bodyCacheKey('post', 'v2'))?.html, 'two');
});
